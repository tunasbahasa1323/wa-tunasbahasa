import { createClient } from "@supabase/supabase-js";

function getSession(request: Request) {
  const cookie = request.headers.get("cookie")?.split("; ").find((item) => item.startsWith("central_management_session="));
  const raw = cookie ? decodeURIComponent(cookie.slice("central_management_session=".length)) : request.headers.get("x-central-session");
  if (!raw) return null;
  try { return JSON.parse(raw) as { id?: string }; } catch { return null; }
}

function getAdminClient() {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return null;
  return createClient(url, key, { auth: { autoRefreshToken: false, persistSession: false } });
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
  const resource = new URL(request.url).searchParams.get("resource");
  if (resource === "access") {
    const { data, error } = await client.from("wa_crm_employee_access").select("employee_id, access_enabled");
    return error ? Response.json({ error: error.message }, { status: 500 }) : Response.json({ data });
  }
  if (resource === "team") {
    const [{ data, error }, { data: access, error: accessError }] = await Promise.all([
      client.from("cm_employees").select("id, nama_lengkap, role, email, no_wa, no_tlp, is_active").order("nama_lengkap"),
      client.from("wa_crm_employee_access").select("employee_id, access_enabled"),
    ]);
    if (error || accessError) return Response.json({ error: (error ?? accessError)?.message }, { status: 500 });
    return Response.json({ data, access });
  }
  if (resource === "messages") {
    const rawPhone = new URL(request.url).searchParams.get("phone") ?? "";
    const phone = rawPhone.replace(/\D/g, "");
    const alternatePhone = phone.startsWith("62") ? `0${phone.slice(2)}` : phone.startsWith("0") ? `62${phone.slice(1)}` : phone;
    if (!phone) return Response.json({ data: [] });
    const { data: conversation } = await client.from("wa_crm_conversations").select("id").in("customer_phone", [phone, alternatePhone]).maybeSingle();
    if (!conversation) return Response.json({ data: [] });
    const { data, error } = await client.from("wa_crm_messages").select("body, direction, sent_at, sender_employee_id").eq("conversation_id", conversation.id).is("deleted_at", null).order("sent_at", { ascending: true });
    if (error) return Response.json({ error: error.message }, { status: 500 });
    const employeeIds = [...new Set((data ?? []).map((message) => message.sender_employee_id).filter(Boolean))];
    const { data: employees, error: employeeError } = employeeIds.length > 0 ? await client.from("cm_employees").select("id, nama_lengkap").in("id", employeeIds) : { data: [], error: null };
    if (employeeError) return Response.json({ error: employeeError.message }, { status: 500 });
    const employeeNames = new Map((employees ?? []).map((employee) => [employee.id, employee.nama_lengkap]));
    return Response.json({ data: (data ?? []).map((message) => ({ ...message, sender_name: message.sender_employee_id ? employeeNames.get(message.sender_employee_id) ?? null : null })) });
  }
  if (resource === "conversation-counts") {
    const { count, error } = await client.from("wa_crm_conversations").select("id", { count: "exact", head: true }).neq("status", "archived");
    return error ? Response.json({ error: error.message }, { status: 500 }) : Response.json({ data: { all: count ?? 0, unread: 0, unreplied: 0 } });
  }
  if (resource === "conversations") {
      const [{ data: conversations, error }, { data: employees, error: employeeError }] = await Promise.all([
        client.from("wa_crm_conversations").select("id, customer_name, customer_phone, last_message_at, last_read_at, status").neq("status", "archived").order("last_message_at", { ascending: false }),
        client.from("cm_employees").select("nama_lengkap, no_wa, no_tlp, email, role"),
      ]);
      if (error || employeeError) return Response.json({ error: (error ?? employeeError)?.message }, { status: 500 });
      const employeeByPhone = new Map<string, { name: string; email: string; role: string }>();
      for (const employee of employees ?? []) {
        for (const value of [employee.no_wa, employee.no_tlp]) {
          const normalized = value?.replace(/\D/g, "");
          if (normalized) employeeByPhone.set(normalized, { name: employee.nama_lengkap, email: employee.email ?? "", role: employee.role ?? "" });
        }
      }
      const ids = (conversations ?? []).map((conversation) => conversation.id);
      const { data: messages, error: messageError } = ids.length > 0 ? await client.from("wa_crm_messages").select("conversation_id, body, message_type, sent_at, direction").in("conversation_id", ids).is("deleted_at", null).order("sent_at", { ascending: false }) : { data: [], error: null };
      if (messageError) return Response.json({ error: messageError.message }, { status: 500 });
      const latest = new Map<string, (typeof messages)[number]>();
      const unread = new Map<string, number>();
      for (const message of messages ?? []) {
        if (!latest.has(message.conversation_id)) latest.set(message.conversation_id, message);
        const conversation = conversations?.find((item) => item.id === message.conversation_id);
        if (message.direction === "inbound" && (!conversation?.last_read_at || new Date(message.sent_at) > new Date(conversation.last_read_at))) unread.set(message.conversation_id, (unread.get(message.conversation_id) ?? 0) + 1);
      }
      return Response.json({ data: (conversations ?? []).map((conversation) => {
        const employee = employeeByPhone.get(conversation.customer_phone.replace(/\D/g, ""));
        return { ...conversation, customer_name: employee?.name ?? conversation.customer_name, employee_email: employee?.email ?? "", employee_role: employee?.role ?? "", unread: unread.get(conversation.id) ?? 0, latest_message: latest.get(conversation.id) ?? null };
      }) });
  }
  if (resource === "contacts") {
    const { data, error } = await client.from("cm_customers").select("id, name, phone, city, country, first_contact_company, relationships, created_at").order("created_at", { ascending: false });
    return error ? Response.json({ error: error.message }, { status: 500 }) : Response.json({ data });
  }
  return Response.json({ error: "Resource tidak dikenal" }, { status: 400 });
}

export async function PATCH(request: Request) {
  const client = await authorize(request);
  if (!client) return Response.json({ error: "Akses WA CRM tidak diizinkan" }, { status: 403 });
  const payload = await request.json() as { employeeId?: string; accessEnabled?: boolean; conversationId?: string; markRead?: boolean };
  if (payload.conversationId && payload.markRead) {
    const { error } = await client.from("wa_crm_conversations").update({ last_read_at: new Date().toISOString() }).eq("id", payload.conversationId);
    return error ? Response.json({ error: error.message }, { status: 500 }) : Response.json({ data: true });
  }
  if (!payload.employeeId || typeof payload.accessEnabled !== "boolean") return Response.json({ error: "Data akses tidak valid" }, { status: 400 });
  const { error } = await client.from("wa_crm_employee_access").upsert({ employee_id: payload.employeeId, access_enabled: payload.accessEnabled, updated_at: new Date().toISOString() });
  return error ? Response.json({ error: error.message }, { status: 500 }) : Response.json({ data: true });
}
