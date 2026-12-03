import { createClient } from "@supabase/supabase-js";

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
  const payload = await request.json() as { event?: string; from?: string; phone?: string; jid?: string; message_id?: string; type?: string; text?: string; message?: string; body?: string; data?: { from?: string; phone?: string; jid?: string; message_id?: string; type?: string; text?: string; message?: string; body?: string; media_url?: string; timestamp?: number }; media_url?: string; timestamp?: number };
  const incoming = payload.data ?? payload;
  const senderValue = incoming.from ?? incoming.phone ?? incoming.jid?.split("@")[0];
  const sender = typeof senderValue === "string" ? senderValue : typeof senderValue === "object" && senderValue !== null ? String((senderValue as { phone?: string; number?: string }).phone ?? (senderValue as { number?: string }).number ?? "") : "";
  if (!sender) return Response.json({ received: true, ignored: true, reason: "sender missing" });
  const client = createClient(url, key, { auth: { autoRefreshToken: false, persistSession: false } });
  const phone = sender.replace(/\D/g, "");
  const messageTime = new Date((incoming.timestamp ?? Math.floor(Date.now() / 1000)) * 1000).toISOString();
  const { data: existingConversation } = await client.from("wa_crm_conversations").select("id").eq("customer_phone", phone).maybeSingle();
  let conversation = existingConversation;
  if (conversation) {
    const { error } = await client.from("wa_crm_conversations").update({ last_message_at: messageTime, updated_at: new Date().toISOString() }).eq("id", conversation.id);
    if (error) return Response.json({ error: error.message }, { status: 500 });
  } else {
    const { data, error } = await client.from("wa_crm_conversations").insert({ customer_phone: phone, customer_name: phone, last_message_at: messageTime, updated_at: new Date().toISOString() }).select("id").single();
    if (error || !data) return Response.json({ error: error?.message ?? "Percakapan gagal disimpan" }, { status: 500 });
    conversation = data;
  }
  const { error } = await client.from("wa_crm_messages").insert({ conversation_id: conversation.id, direction: "inbound", message_type: incoming.type ?? "text", body: incoming.text ?? incoming.message ?? incoming.body ?? "", media_url: incoming.media_url ?? null, provider_message_id: incoming.message_id ?? null, sent_at: messageTime });
  if (error) return Response.json({ error: error.message }, { status: 500 });
  return Response.json({ received: true, saved: true });
}
