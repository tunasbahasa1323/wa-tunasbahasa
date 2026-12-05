alter table public.wa_crm_conversations
  add column if not exists whatsapp_jid text;

create index if not exists wa_crm_conversations_whatsapp_jid_idx
  on public.wa_crm_conversations(whatsapp_jid)
  where whatsapp_jid is not null;
