import { createClient } from "@supabase/supabase-js";

function getSession(request: Request) {
  const cookie = request.headers.get("cookie")?.split("; ").find((item) => item.startsWith("central_management_session="));
  const rawSession = cookie ? decodeURIComponent(cookie.slice("central_management_session=".length)) : request.headers.get("x-central-session");
  if (!rawSession) return null;
  try {
    return JSON.parse(rawSession) as { id?: string };
  } catch {
    return null;
  }
}

function getAdminClient() {
  const url = process.env.SUPABASE_URL;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceRoleKey) return null;
  return createClient(url, serviceRoleKey, { auth: { autoRefreshToken: false, persistSession: false } });
}

async function authorize(request: Request) {
  const session = getSession(request);
  const client = getAdminClient();
  if (!session?.id || !client) return null;
  const { data } = await client.from("wa_crm_employee_access").select("access_enabled").eq("employee_id", session.id).maybeSingle();
  return data?.access_enabled ? client : null;
}

export async function GET(request: Request) {
  const client = await authorize(request);
  if (!client) return Response.json({ error: "Akses WA CRM tidak diizinkan" }, { status: 403 });
  const { data, error } = await client.from("wa_crm_templates").select("id, name, category, body").eq("is_active", true).order("created_at", { ascending: false });
  if (error) return Response.json({ error: error.message }, { status: 500 });
  return Response.json({ data });
}

export async function PATCH(request: Request) {
  const client = await authorize(request);
  if (!client) return Response.json({ error: "Akses WA CRM tidak diizinkan" }, { status: 403 });
  const payload = await request.json() as { id?: string; name?: string; body?: string };
  const name = payload.name?.trim();
  const body = payload.body?.trim();
  if (!payload.id || !name || !body) return Response.json({ error: "Data template tidak valid" }, { status: 400 });
  const { data, error } = await client.from("wa_crm_templates").update({ name, body, updated_at: new Date().toISOString() }).eq("id", payload.id).select("id, name, category, body").single();
  if (error) return Response.json({ error: error.message }, { status: 500 });
  return Response.json({ data });
}

export async function DELETE(request: Request) {
  const client = await authorize(request);
  if (!client) return Response.json({ error: "Akses WA CRM tidak diizinkan" }, { status: 403 });
  const id = new URL(request.url).searchParams.get("id");
  if (!id) return Response.json({ error: "ID template tidak valid" }, { status: 400 });
  const { error } = await client.from("wa_crm_templates").update({ is_active: false, updated_at: new Date().toISOString() }).eq("id", id);
  if (error) return Response.json({ error: error.message }, { status: 500 });
  return Response.json({ data: true });
}

export async function POST(request: Request) {
  const client = await authorize(request);
  if (!client) return Response.json({ error: "Akses WA CRM tidak diizinkan" }, { status: 403 });
  const payload = await request.json() as { name?: string; body?: string };
  const name = payload.name?.trim();
  const body = payload.body?.trim();
  if (!name || !body) return Response.json({ error: "Nama dan isi template wajib diisi" }, { status: 400 });
  const { data, error } = await client.from("wa_crm_templates").insert({ name, category: "Custom", body }).select("id, name, category, body").single();
  if (error) return Response.json({ error: error.message }, { status: 500 });
  return Response.json({ data }, { status: 201 });
}
