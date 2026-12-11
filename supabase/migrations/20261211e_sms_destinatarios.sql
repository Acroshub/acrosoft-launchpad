-- SMS: un registro por número (+1…) que sirve para dos cosas:
--   · first_sent_at: el «Reply STOP to opt out.» solo va en el primer SMS a cada número.
--   · opted_out_at: quién se dio de baja (respondió STOP o Twilio lo rechazó con 21610).
-- Lo escriben run-automations y twilio-sms-webhook (service role); el superadmin solo lo lee.

create table if not exists public.crm_sms_recipients (
  phone           text primary key check (phone ~ '^\+1[0-9]{10}$'),
  first_sent_at   timestamptz,
  last_sent_at    timestamptz,
  opted_out_at    timestamptz,
  opt_out_source  text check (opt_out_source in ('stop', 'twilio_21610')),
  opted_in_at     timestamptz,
  updated_at      timestamptz not null default now()
);

alter table public.crm_sms_recipients enable row level security;
revoke all on public.crm_sms_recipients from anon, authenticated;
grant select on public.crm_sms_recipients to authenticated;

create policy "superadmin_lee" on public.crm_sms_recipients
  for select to authenticated
  using (public.is_acrosoft_admin());
