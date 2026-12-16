-- Ad Accounts: Business Managers (BM) de Meta y las Ad Accounts que tiene cada una.
-- Solo el superadmin en su cuenta principal (ni subcuentas ni staff). Mismas reglas que Tareas / Rentabilidad.
-- Los IDs salen de los links; una Ad Account marcada «en uso» no esconde su BM.

create table public.crm_business_managers (
  id         uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  user_id    uuid not null references auth.users(id) on delete cascade,
  bm_id      text not null check (bm_id ~ '^[0-9]{5,20}$'),
  name       text not null check (length(btrim(name)) between 1 and 120),
  url        text not null check (url ~* '^https?://' and length(url) <= 2000),
  unique (user_id, bm_id)
);
create index crm_business_managers_user_id_idx on public.crm_business_managers (user_id);

create table public.crm_bm_ad_accounts (
  id                  uuid primary key default gen_random_uuid(),
  created_at          timestamptz not null default now(),
  user_id             uuid not null references auth.users(id) on delete cascade,
  business_manager_id uuid not null references public.crm_business_managers(id) on delete cascade,
  account_id          text not null check (account_id ~ '^[0-9]{5,20}$'),
  name                text not null default '' check (length(name) <= 120),
  url                 text not null check (url ~* '^https?://' and length(url) <= 2000),
  in_use              boolean not null default false,
  unique (user_id, account_id)
);
create index crm_bm_ad_accounts_bm_idx on public.crm_bm_ad_accounts (business_manager_id);
create index crm_bm_ad_accounts_user_id_idx on public.crm_bm_ad_accounts (user_id);

alter table public.crm_business_managers enable row level security;
alter table public.crm_bm_ad_accounts enable row level security;

do $$
declare t text;
begin
  foreach t in array array['crm_business_managers', 'crm_bm_ad_accounts'] loop
    -- Solo el superadmin, y solo sus propias filas
    execute format('create policy "Solo superadmin %1$s" on public.%1$I for all to authenticated
      using (public.is_acrosoft_admin() and auth.uid() = user_id)
      with check (public.is_acrosoft_admin() and auth.uid() = user_id)', t);

    -- Dentro de una subcuenta no se ve nada de la cuenta principal (nunca concede acceso)
    execute format('create policy "cuenta_activa" on public.%I as restrictive for all to authenticated
      using ((select public.current_account_id()) is null or user_id = (select public.current_account_id()))
      with check ((select public.current_account_id()) is null or user_id = (select public.current_account_id()))', t);
  end loop;
end $$;

revoke all on public.crm_business_managers, public.crm_bm_ad_accounts from anon;
