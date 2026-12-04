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
  if (resource === "push-config") {
    return Response.json({ data: { publicKey: process.env.VAPID_PUBLIC_KEY ?? "" } });
  }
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
    const { data, error } = await client.from("wa_crm_messages").select("body, direction, sent_at, message_type, media_url, sender_employee_id, provider_message_id").eq("conversation_id", conversation.id).is("deleted_at", null).order("sent_at", { ascending: true });
    if (error) return Response.json({ error: error.message }, { status: 500 });
    const employeeIds = [...new Set((data ?? []).map((message) => message.sender_employee_id).filter(Boolean))];
    const { data: employees, error: employeeError } = employeeIds.length > 0 ? await client.from("cm_employees").select("id, nama_lengkap").in("id", employeeIds) : { data: [], error: null };
    if (employeeError) return Response.json({ error: employeeError.message }, { status: 500 });
    const employeeNames = new Map((employees ?? []).map((employee) => [employee.id, employee.nama_lengkap]));
    return Response.json({ data: (data ?? []).map((message) => ({ ...message, sender_name: message.sender_employee_id ? employeeNames.get(message.sender_employee_id) ?? null : null })) });
  }
  if (resource === "conversation-counts") {
    const { data: conversations, error } = await client.from("wa_crm_conversations").select("id, last_read_at").neq("status", "archived");
    if (error) return Response.json({ error: error.message }, { status: 500 });
    const ids = (conversations ?? []).map((conversation) => conversation.id);
    const { data: messages, error: messageError } = ids.length > 0 ? await client.from("wa_crm_messages").select("conversation_id, direction, sent_at").in("conversation_id", ids).is("deleted_at", null) : { data: [], error: null };
    if (messageError) return Response.json({ error: messageError.message }, { status: 500 });
    const unread = (messages ?? []).filter((message) => { const conversation = conversations?.find((item) => item.id === message.conversation_id); return message.direction === "inbound" && (!conversation?.last_read_at || new Date(message.sent_at) > new Date(conversation.last_read_at)); }).length;
    return Response.json({ data: { all: conversations?.length ?? 0, unread, unreplied: 0 } });
  }
  if (resource === "conversations") {
      const [{ data: conversations, error }, { data: employees, error: employeeError }, { data: customers, error: customerError }] = await Promise.all([
        client.from("wa_crm_conversations").select("id, customer_name, customer_phone, last_message_at, last_read_at, status").neq("status", "archived").order("last_message_at", { ascending: false }),
        client.from("cm_employees").select("nama_lengkap, no_wa, no_tlp, email, role"),
              client.from("cm_customers").select("name, phone"),
      ]);
            if (error || employeeError || customerError) return Response.json({ error: (error ?? employeeError ?? customerError)?.message }, { status: 500 });
      const employeeByPhone = new Map<string, { name: string; email: string; role: string }>();
            const customerByPhone = new Map<string, string>();
            for (const customer of customers ?? []) {
              const normalized = customer.phone?.replace(/\D/g, "");
              if (normalized && customer.name) customerByPhone.set(normalized, customer.name);
            }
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
        const normalizedPhone = conversation.customer_phone.replace(/\D/g, "");
                const employee = employeeByPhone.get(normalizedPhone);
                return { ...conversation, customer_name: employee?.name ?? customerByPhone.get(normalizedPhone) ?? conversation.customer_name, employee_email: employee?.email ?? "", employee_role: employee?.role ?? "", unread: unread.get(conversation.id) ?? 0, latest_message: latest.get(conversation.id) ?? null };
      }) });
  }
  if (resource === "leads" || resource === "contacts") {
    const [{ data, error }, { data: paidOrders, error: orderError }] = await Promise.all([
      client.from("cm_customers").select("id, name, phone, city, country, first_contact_company, lead_source, lead_status, relationships, created_at").order("created_at", { ascending: false }),
      client.from("tu_orders").select("customer_phone").eq("status", "paid"),
    ]);
    const ordersAvailable = !orderError || !/Could not find the table .*tu_orders.*schema cache/i.test(orderError.message);
    if (error || (orderError && ordersAvailable)) return Response.json({ error: (error ?? orderError)?.message }, { status: 500 });
    const paidPhones = new Set((paidOrders ?? []).map((order) => order.customer_phone?.replace(/\D/g, "")).filter(Boolean));
    const normalizedCustomerPhones = new Set((data ?? []).map((customer) => customer.phone?.replace(/\D/g, "")).filter(Boolean));
    const customerIdsToPromote = (data ?? []).filter((customer) => customer.lead_status === "lead" && paidPhones.has(customer.phone?.replace(/\D/g, ""))).map((customer) => customer.id);
    if (customerIdsToPromote.length > 0) await client.from("cm_customers").update({ lead_status: "customer" }).in("id", customerIdsToPromote);
    if (resource === "leads") {
      const { data: conversations, error: conversationError } = await client.from("wa_crm_conversations").select("customer_name, customer_phone, created_at").neq("status", "archived").order("created_at", { ascending: false });
      if (conversationError) return Response.json({ error: conversationError.message }, { status: 500 });
      const knownPhones = new Set<string>();
      const { data: employees } = await client.from("cm_employees").select("no_wa, no_tlp");
      for (const employee of employees ?? []) for (const value of [employee.no_wa, employee.no_tlp]) { const normalized = value?.replace(/\D/g, ""); if (normalized) knownPhones.add(normalized); }
      const leads = (data ?? []).filter((customer) => customer.lead_status === "lead" && !paidPhones.has(customer.phone?.replace(/\D/g, ""))).map((customer) => ({ ...customer, lead_source: customer.lead_source || "WhatsApp" }));
      const fallbackLeads = (conversations ?? []).filter((conversation) => { const phone = conversation.customer_phone?.replace(/\D/g, ""); return phone && !normalizedCustomerPhones.has(phone) && !knownPhones.has(phone) && !paidPhones.has(phone); }).map((conversation) => ({ id: `conversation-${conversation.customer_phone}`, name: conversation.customer_name && conversation.customer_name !== conversation.customer_phone ? conversation.customer_name : `Lead WhatsApp ${conversation.customer_phone}`, phone: conversation.customer_phone, lead_source: "WhatsApp", first_contact_company: "", created_at: conversation.created_at }));
      return Response.json({ data: [...leads, ...fallbackLeads] });
    }
    return Response.json({ data: (data ?? []).filter((customer) => customer.lead_status !== "lead" || paidPhones.has(customer.phone?.replace(/\D/g, ""))) });
  }
  return Response.json({ error: "Resource tidak dikenal" }, { status: 400 });
}

export async function PATCH(request: Request) {
  const client = await authorize(request);
  if (!client) return Response.json({ error: "Akses WA CRM tidak diizinkan" }, { status: 403 });
  const payload = await request.json() as { employeeId?: string; accessEnabled?: boolean; conversationId?: string; markRead?: boolean; leadId?: string; leadSource?: string; firstContactCompany?: string };
  if (payload.conversationId && payload.markRead) {
    const { error } = await client.from("wa_crm_conversations").update({ last_read_at: new Date().toISOString() }).eq("id", payload.conversationId);
    return error ? Response.json({ error: error.message }, { status: 500 }) : Response.json({ data: true });
  }
  if (payload.leadId) {
    const { error } = await client.from("cm_customers").update({ lead_source: payload.leadSource ?? "", first_contact_company: payload.firstContactCompany ?? "" }).eq("id", payload.leadId);
    return error ? Response.json({ error: error.message }, { status: 500 }) : Response.json({ data: true });
  }
  if (!payload.employeeId || typeof payload.accessEnabled !== "boolean") return Response.json({ error: "Data akses tidak valid" }, { status: 400 });
  const { error } = await client.from("wa_crm_employee_access").upsert({ employee_id: payload.employeeId, access_enabled: payload.accessEnabled, updated_at: new Date().toISOString() });
  return error ? Response.json({ error: error.message }, { status: 500 }) : Response.json({ data: true });
}
