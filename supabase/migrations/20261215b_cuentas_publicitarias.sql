-- Cuentas publicitarias de un contacto (cliente SaaS): links a sus cuentas de Facebook Ads / Google Ads, varias si hace falta.
-- Solo las ve y edita el dueño de la cuenta (el superadmin); el personal (staff) no tiene política, así que no las ve.
-- Mismas reglas de cuenta activa / agencia que crm_contact_notes.

create table if not exists public.crm_contact_ad_accounts (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references auth.users (id),
  contact_id  uuid not null references public.crm_contacts (id) on delete cascade,
  platform    text not null check (platform in ('facebook', 'google')),
  url         text not null check (url ~* '^https?://' and length(url) <= 2000),
  created_at  timestamptz not null default now()
);

create index if not exists crm_contact_ad_accounts_contact_idx on public.crm_contact_ad_accounts (contact_id, created_at);

alter table public.crm_contact_ad_accounts enable row level security;

drop policy if exists "Users manage own ad accounts" on public.crm_contact_ad_accounts;
create policy "Users manage own ad accounts" on public.crm_contact_ad_accounts
  for all using (user_id = auth.uid()) with check (user_id = auth.uid());

drop policy if exists agencia_en_subcuenta on public.crm_contact_ad_accounts;
create policy agencia_en_subcuenta on public.crm_contact_ad_accounts
  for all to authenticated
  using (user_id = (select public.agency_account_id()))
  with check (user_id = (select public.agency_account_id()));

drop policy if exists cuenta_activa on public.crm_contact_ad_accounts;
create policy cuenta_activa on public.crm_contact_ad_accounts
  as restrictive for all to authenticated
  using (((select public.current_account_id()) is null) or (user_id = (select public.current_account_id())))
  with check (((select public.current_account_id()) is null) or (user_id = (select public.current_account_id())));

-- anon no necesita nada de esta tabla.
revoke all on public.crm_contact_ad_accounts from anon;
