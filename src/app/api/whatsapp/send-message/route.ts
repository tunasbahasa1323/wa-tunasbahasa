import { createClient } from "@supabase/supabase-js";

const providerUrl = "https://app.omnichat.id/api/whatsapp/send-message";

function getAdminClient() {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  return url && key ? createClient(url, key, { auth: { autoRefreshToken: false, persistSession: false } }) : null;
}

function getSession(request: Request) {
  const cookie = request.headers.get("cookie")?.split("; ").find((item) => item.startsWith("central_management_session="));
  const raw = cookie ? decodeURIComponent(cookie.slice("central_management_session=".length)) : request.headers.get("x-central-session");
  if (!raw) return null;
  try { return JSON.parse(raw) as { id?: string; name?: string }; } catch { return null; }
}

export async function POST(request: Request) {
  const client = getAdminClient();
  const session = getSession(request);
  const apiKey = process.env.OMNICHAT_API_KEY;
  const deviceKey = process.env.OMNICHAT_DEVICE_KEY;
  if (!client || !session?.id || !apiKey || !deviceKey) return Response.json({ error: "Konfigurasi WhatsApp belum lengkap" }, { status: 500 });
  const { data: access } = await client.from("wa_crm_employee_access").select("access_enabled").eq("employee_id", session.id).maybeSingle();
  if (!access?.access_enabled) return Response.json({ error: "Akses WA CRM tidak diizinkan" }, { status: 403 });
  const payload = await request.json() as Record<string, unknown>;
  const phone = typeof payload.phone === "string" ? payload.phone.replace(/\D/g, "") : "";
  const type = typeof payload.type === "string" ? payload.type : "text";
  const text = typeof payload.text === "string" ? payload.text.trim() : "";
  const mediaUrl = typeof payload.media_url === "string" ? payload.media_url : "";
  const fileName = typeof payload.file_name === "string" ? payload.file_name : "";
  const supportedTypes = new Set(["text", "image", "document", "video", "audio"]);
  if (!phone || !supportedTypes.has(type) || (type === "text" ? !text : !mediaUrl)) return Response.json({ error: "Nomor atau isi pesan tidak valid" }, { status: 400 });
  const providerPayload = { phone, device_key: deviceKey, api_key: apiKey, method: type, type, text, url: mediaUrl, media_url: mediaUrl, caption: text, filename: fileName, is_group: false };
  const providerResponse = await fetch(providerUrl, { method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json" }, body: JSON.stringify(providerPayload) });
  const providerBody = await providerResponse.text();
  let result: { status?: boolean; message?: string; message_id?: string } = {};
  if (providerBody.trim()) {
    try {
      result = JSON.parse(providerBody) as { status?: boolean; message?: string; message_id?: string };
    } catch {
      const contentType = providerResponse.headers.get("content-type") ?? "unknown";
      const responsePreview = providerBody.replace(/\s+/g, " ").trim().slice(0, 240);
      return Response.json({ error: `Respons Omnichat bukan JSON yang valid (HTTP ${providerResponse.status}, ${contentType}): ${responsePreview || "body kosong"}` }, { status: 502 });
    }
  }
  if (!providerResponse.ok || result.status === false || !providerBody.trim()) return Response.json({ error: result.message ?? `Omnichat tidak memberikan respons (${providerResponse.status})` }, { status: providerResponse.ok ? 502 : providerResponse.status });

  if (supportedTypes.has(type)) {
    const { data: existingConversation } = await client.from("wa_crm_conversations").select("id").eq("customer_phone", phone).maybeSingle();
    const now = new Date().toISOString();
    const conversation = existingConversation
      ? existingConversation
      : (await client.from("wa_crm_conversations").insert({ customer_name: phone, customer_phone: phone }).select("id").single()).data;
    if (!conversation) return Response.json({ error: "Percakapan berhasil dikirim, tetapi gagal dibuat di database" }, { status: 500 });
    const { error: conversationError } = await client.from("wa_crm_conversations").update({ last_message_at: now, updated_at: now }).eq("id", conversation.id);
    if (conversationError) return Response.json({ error: `Pesan terkirim, tetapi percakapan gagal diperbarui: ${conversationError.message}` }, { status: 500 });
    const { data: savedMessage, error: messageError } = await client.from("wa_crm_messages").insert({ conversation_id: conversation.id, sender_employee_id: session.id, direction: "outbound", message_type: type, body: text || fileName || mediaUrl, media_url: mediaUrl || null, provider_message_id: result.message_id ?? null, sent_at: now }).select("body, direction, sent_at").single();
    if (messageError || !savedMessage) return Response.json({ error: `Pesan terkirim, tetapi gagal disimpan di database: ${messageError?.message ?? "data pesan kosong"}` }, { status: 500 });
    const { data: employee } = await client.from("cm_employees").select("nama_lengkap").eq("id", session.id).maybeSingle();
    return Response.json({ ...result, saved_message: { ...savedMessage, sender_name: employee?.nama_lengkap ?? session.name ?? null } });
  }
  return Response.json(result);
}
