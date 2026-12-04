import { createClient } from "@supabase/supabase-js";

function sessionId(request: Request) {
  const cookie = request.headers.get("cookie")?.split("; ").find((item) => item.startsWith("central_management_session="));
  const raw = cookie ? decodeURIComponent(cookie.slice("central_management_session=".length)) : request.headers.get("x-central-session");
  if (!raw) return null;
  try { return (JSON.parse(raw) as { id?: string }).id ?? null; } catch { return null; }
}

function client() {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  return url && key ? createClient(url, key, { auth: { autoRefreshToken: false, persistSession: false } }) : null;
}

export async function POST(request: Request) {
  const employeeId = sessionId(request);
  const supabase = client();
  if (!employeeId || !supabase) return Response.json({ error: "Sesi atau database tidak valid" }, { status: 401 });
  const subscription = await request.json() as { endpoint?: string; keys?: { p256dh?: string; auth?: string } };
  if (!subscription.endpoint || !subscription.keys?.p256dh || !subscription.keys.auth) return Response.json({ error: "Push subscription tidak valid" }, { status: 400 });
  const { data: access } = await supabase.from("wa_crm_employee_access").select("access_enabled").eq("employee_id", employeeId).maybeSingle();
  if (!access?.access_enabled) return Response.json({ error: "Akses WA CRM tidak diizinkan" }, { status: 403 });
  const { error } = await supabase.from("wa_crm_push_subscriptions").upsert({ employee_id: employeeId, endpoint: subscription.endpoint, p256dh: subscription.keys.p256dh, auth: subscription.keys.auth, user_agent: request.headers.get("user-agent") ?? "", updated_at: new Date().toISOString() }, { onConflict: "endpoint" });
  return error ? Response.json({ error: error.message }, { status: 500 }) : Response.json({ data: true });
}

export async function DELETE(request: Request) {
  const employeeId = sessionId(request);
  const supabase = client();
  if (!employeeId || !supabase) return Response.json({ error: "Sesi atau database tidak valid" }, { status: 401 });
  const subscription = await request.json() as { endpoint?: string };
  if (!subscription.endpoint) return Response.json({ error: "Endpoint tidak valid" }, { status: 400 });
  const { error } = await supabase.from("wa_crm_push_subscriptions").delete().eq("employee_id", employeeId).eq("endpoint", subscription.endpoint);
  return error ? Response.json({ error: error.message }, { status: 500 }) : Response.json({ data: true });
}
