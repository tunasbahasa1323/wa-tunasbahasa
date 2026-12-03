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
  try { return JSON.parse(raw) as { id?: string }; } catch { return null; }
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
  if (!phone || !["text", "image", "video", "audio", "document", "location", "template"].includes(type)) return Response.json({ error: "Nomor atau tipe pesan tidak valid" }, { status: 400 });
  const providerResponse = await fetch(providerUrl, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...payload, api_key: apiKey, device_key: deviceKey, phone, type }) });
  const result = await providerResponse.json() as { status?: boolean; message?: string; message_id?: string };
  if (!providerResponse.ok || result.status === false) return Response.json({ error: result.message ?? "Pesan gagal dikirim" }, { status: providerResponse.ok ? 502 : providerResponse.status });

  if (type === "text" && typeof payload.text === "string") {
    const { data: existingConversation } = await client.from("wa_crm_conversations").select("id").eq("customer_phone", phone).maybeSingle();
    const now = new Date().toISOString();
    const conversation = existingConversation
      ? existingConversation
      : (await client.from("wa_crm_conversations").insert({ customer_name: phone, customer_phone: phone }).select("id").single()).data;
    if (conversation) {
      await client.from("wa_crm_conversations").update({ last_message_at: now, updated_at: now }).eq("id", conversation.id);
      await client.from("wa_crm_messages").insert({ conversation_id: conversation.id, sender_employee_id: session.id, direction: "outbound", message_type: "text", body: payload.text, provider_message_id: result.message_id ?? null, sent_at: now });
    }
  }
  return Response.json(result);
}
