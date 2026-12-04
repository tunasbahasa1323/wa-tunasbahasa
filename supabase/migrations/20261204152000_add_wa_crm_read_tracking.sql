alter table public.wa_crm_conversations
  add column if not exists last_read_at timestamptz;
