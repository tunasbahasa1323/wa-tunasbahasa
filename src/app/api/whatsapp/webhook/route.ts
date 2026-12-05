import { createClient } from "@supabase/supabase-js";
import { notifyEmployees } from "@/lib/push";

export async function GET() {
  return Response.json({ ok: true, endpoint: "whatsapp-webhook", method: "POST required" });
}

export async function PUT(request: Request) {
  return POST(request);
}

export async function POST(request: Request) {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return Response.json({ error: "Database belum dikonfigurasi" }, { status: 500 });
  const payload = await request.json() as { device_key?: string; name?: string; event?: string; from?: string; phone?: string; sender?: string; sender_phone?: string; remoteJid?: string; chatId?: string; jid?: string; message_id?: string; type?: string; text?: string; message?: string; body?: string; media_url?: string; timestamp?: number; data?: { from?: string; phone?: string; sender?: string; sender_phone?: string; remoteJid?: string; chatId?: string; jid?: string; message_id?: string; type?: string; text?: string; message?: string; body?: string; media_url?: string; timestamp?: number } };
  const incoming = payload.data ?? payload;
  const incomingRecord = incoming as Record<string, unknown>;
    const nestedContact = incomingRecord.contact as Record<string, unknown> | undefined;
    const nestedSender = incomingRecord.sender as Record<string, unknown> | undefined;
  const senderValue = incomingRecord.from ?? incomingRecord.phone ?? incomingRecord.sender ?? incomingRecord.sender_phone ?? incomingRecord.remoteJid ?? incomingRecord.chatId ?? incomingRecord.jid;
  const sender = typeof senderValue === "string" ? senderValue : typeof senderValue === "object" && senderValue !== null ? String((senderValue as { phone?: string; number?: string }).phone ?? (senderValue as { number?: string }).number ?? "") : "";
  const normalizedSender = sender.replace(/@s\.whatsapp\.net$/, "").replace(/@g\.us$/, "");
  const chatJid = typeof incomingRecord.jid === "string" ? incomingRecord.jid : typeof incomingRecord.remoteJid === "string" ? incomingRecord.remoteJid : payload.jid;
  const providerName = incomingRecord.name ?? incomingRecord.push_name ?? incomingRecord.notify_name ?? nestedContact?.name ?? nestedContact?.push_name ?? nestedSender?.name ?? nestedSender?.push_name ?? payload.name;
  const customerName = typeof providerName === "string" && providerName.trim() ? providerName.trim() : normalizedSender;
  const mediaCandidate = incomingRecord.media_url ?? incomingRecord.url ?? incomingRecord.link ?? incomingRecord.download_url ?? incomingRecord.media ?? incomingRecord.image ?? incomingRecord.document ?? incomingRecord.video ?? incomingRecord.audio ?? incomingRecord.file ?? incomingRecord.file_url ?? incomingRecord.attachment ?? (payload as Record<string, unknown>).media_url;
  const mediaUrl = typeof mediaCandidate === "string" ? mediaCandidate : mediaCandidate && typeof mediaCandidate === "object" ? String((mediaCandidate as { url?: string; link?: string; download_url?: string }).url ?? (mediaCandidate as { link?: string }).link ?? (mediaCandidate as { download_url?: string }).download_url ?? "") : "";
  const messageBody = String(incoming.text ?? (incomingRecord.caption as string | undefined) ?? incoming.message ?? incoming.body ?? payload.message ?? (mediaUrl ? "Lampiran WhatsApp" : ""));
  const providerMessageId = incoming.message_id ?? payload.message_id ?? null;
  console.info("[whatsapp-webhook] received", { event: payload.event, from: normalizedSender || null, jid: chatJid || null, messageId: providerMessageId, hasMessage: Boolean(messageBody), type: incoming.type ?? payload.type });
  const client = createClient(url, key, { auth: { autoRefreshToken: false, persistSession: false } });
  let phone = normalizedSender.replace(/\D/g, "");
  if (!phone && customerName) {
    const { data: namedConversation } = await client.from("wa_crm_conversations").select("customer_phone").eq("customer_name", customerName).maybeSingle();
    phone = namedConversation?.customer_phone?.replace(/\D/g, "") ?? "";
  }
  if (!phone) return Response.json({ received: true, ignored: true, reason: "sender missing; webhook did not include a phone number" });
  if (!phone || (!messageBody.trim() && !mediaUrl)) return Response.json({ received: true, ignored: true, reason: !phone ? "sender invalid" : "message missing" });
  const messageTime = new Date((incoming.timestamp ?? payload.timestamp ?? Math.floor(Date.now() / 1000)) * 1000).toISOString();
  const { data: existingConversation } = await client.from("wa_crm_conversations").select("id, customer_phone, whatsapp_jid").or(`customer_phone.eq.${phone},whatsapp_jid.eq.${chatJid ?? ""}`).maybeSingle();
    const [{ data: knownCustomer }, { data: knownEmployee }] = await Promise.all([
      client.from("cm_customers").select("id").eq("phone", phone).maybeSingle(),
      client.from("cm_employees").select("id").or(`no_wa.eq.${phone},no_tlp.eq.${phone}`).maybeSingle(),
    ]);
    if (!knownCustomer && !knownEmployee) {
      const { error: leadError } = await client.from("cm_customers").insert({ name: customerName, phone, lead_status: "lead", lead_source: "WhatsApp", first_contact_company: "" });
      if (leadError) return Response.json({ error: leadError.message }, { status: 500 });
    }
  let conversation = existingConversation;
  if (conversation) {
    const { error } = await client.from("wa_crm_conversations").update({ whatsapp_jid: chatJid ?? conversation.whatsapp_jid ?? null, last_message_at: messageTime, updated_at: new Date().toISOString() }).eq("id", conversation.id);
    if (error) return Response.json({ error: error.message }, { status: 500 });
  } else {
    const { data, error } = await client.from("wa_crm_conversations").insert({ customer_phone: phone, customer_name: customerName, whatsapp_jid: chatJid ?? null, last_message_at: messageTime, updated_at: new Date().toISOString() }).select("id, customer_phone, whatsapp_jid").single();
    if (error || !data) return Response.json({ error: error?.message ?? "Percakapan gagal disimpan" }, { status: 500 });
    conversation = data;
  }
  if (!conversation) return Response.json({ error: "Percakapan gagal disimpan" }, { status: 500 });
  const providerType = String(incoming.type ?? incomingRecord.message_type ?? payload.type ?? "").toLowerCase();
  const messageType = mediaUrl ? (providerType === "media" ? "image" : providerType || "image") : (providerType || "text");
  const { error } = await client.from("wa_crm_messages").insert({ conversation_id: conversation.id, direction: "inbound", message_type: messageType, body: messageBody, media_url: mediaUrl || null, provider_message_id: providerMessageId, sent_at: messageTime });
  if (error) return Response.json({ error: error.message }, { status: 500 });
  try {
    await notifyEmployees(client, { title: customerName, body: messageBody, url: `/?phone=${encodeURIComponent(phone)}`, conversationId: conversation.id });
  } catch (pushError) {
    console.error("[whatsapp-webhook] Push notification gagal", pushError);
  }
  return Response.json({ received: true, saved: true });
}
