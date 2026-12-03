import { createClient } from "@supabase/supabase-js";

export async function POST(request: Request) {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return Response.json({ error: "Database belum dikonfigurasi" }, { status: 500 });
  const payload = await request.json() as { event?: string; from?: string; jid?: string; message_id?: string; type?: string; text?: string; media_url?: string; timestamp?: number };
  if (payload.event !== "message.received" || !payload.from) return Response.json({ received: true });
  const client = createClient(url, key, { auth: { autoRefreshToken: false, persistSession: false } });
  const phone = payload.from.replace(/\D/g, "");
  const { data: conversation, error: conversationError } = await client.from("wa_crm_conversations").upsert({ customer_phone: phone, customer_name: phone, last_message_at: new Date((payload.timestamp ?? Math.floor(Date.now() / 1000)) * 1000).toISOString(), updated_at: new Date().toISOString() }, { onConflict: "customer_phone" }).select("id").single();
  if (conversationError || !conversation) return Response.json({ error: conversationError?.message ?? "Percakapan gagal disimpan" }, { status: 500 });
  const { error } = await client.from("wa_crm_messages").insert({ conversation_id: conversation.id, direction: "inbound", message_type: payload.type ?? "text", body: payload.text ?? "", media_url: payload.media_url ?? null, provider_message_id: payload.message_id ?? null, sent_at: new Date((payload.timestamp ?? Math.floor(Date.now() / 1000)) * 1000).toISOString() });
  if (error) return Response.json({ error: error.message }, { status: 500 });
  return Response.json({ received: true });
}
