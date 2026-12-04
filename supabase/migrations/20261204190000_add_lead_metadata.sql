alter table public.cm_customers
  add column if not exists lead_status text not null default 'customer',
  add column if not exists lead_source text not null default '',
  add column if not exists first_contact_company text not null default '';

create index if not exists cm_customers_lead_status_idx on public.cm_customers (lead_status, created_at desc);
