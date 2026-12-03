create table if not exists public.wa_crm_employee_access (
  employee_id uuid primary key references public.cm_employees(id) on delete cascade,
  access_enabled boolean not null default false,
  granted_by uuid references public.cm_employees(id) on delete set null,
  granted_at timestamptz,
  updated_at timestamptz not null default now()
);

create table if not exists public.wa_crm_conversations (
  id uuid primary key default gen_random_uuid(),
  customer_name text not null,
  customer_phone text not null,
  customer_email text not null default '',
  status text not null default 'open' check (status in ('open', 'closed', 'archived')),
  assigned_employee_id uuid references public.cm_employees(id) on delete set null,
  last_message_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.wa_crm_messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.wa_crm_conversations(id) on delete cascade,
  sender_employee_id uuid references public.cm_employees(id) on delete set null,
  direction text not null check (direction in ('inbound', 'outbound')),
  message_type text not null default 'text' check (message_type in ('text', 'image', 'document', 'video', 'audio', 'location', 'template')),
  body text not null default '',
  media_url text,
  reply_to_message_id uuid references public.wa_crm_messages(id) on delete set null,
  provider_message_id text,
  sent_at timestamptz not null default now(),
  edited_at timestamptz,
  deleted_at timestamptz
);

create table if not exists public.wa_crm_templates (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  category text not null default 'General',
  body text not null,
  created_by uuid references public.cm_employees(id) on delete set null,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists wa_crm_conversations_assigned_employee_idx on public.wa_crm_conversations(assigned_employee_id);
create index if not exists wa_crm_conversations_last_message_idx on public.wa_crm_conversations(last_message_at desc);
create index if not exists wa_crm_messages_conversation_sent_idx on public.wa_crm_messages(conversation_id, sent_at);
create index if not exists wa_crm_templates_active_idx on public.wa_crm_templates(is_active, created_at desc);

alter table public.wa_crm_employee_access enable row level security;
alter table public.wa_crm_conversations enable row level security;
alter table public.wa_crm_messages enable row level security;
alter table public.wa_crm_templates enable row level security;

create policy "Authenticated users can read WA CRM access"
  on public.wa_crm_employee_access for select to authenticated using (true);
create policy "Authenticated users can manage WA CRM access"
  on public.wa_crm_employee_access for all to authenticated using (true) with check (true);

create policy "Authenticated users can read WA CRM conversations"
  on public.wa_crm_conversations for select to authenticated using (true);
create policy "Authenticated users can manage WA CRM conversations"
  on public.wa_crm_conversations for all to authenticated using (true) with check (true);

create policy "Authenticated users can read WA CRM messages"
  on public.wa_crm_messages for select to authenticated using (true);
create policy "Authenticated users can manage WA CRM messages"
  on public.wa_crm_messages for all to authenticated using (true) with check (true);

create policy "Authenticated users can read WA CRM templates"
  on public.wa_crm_templates for select to authenticated using (true);
create policy "Authenticated users can manage WA CRM templates"
  on public.wa_crm_templates for all to authenticated using (true) with check (true);
