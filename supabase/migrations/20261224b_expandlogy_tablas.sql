-- Expandlogy por tablas (como hojas de Excel): cada una con sus trabajos y su link de pago; se cierra al terminar.
-- El link público es uno solo y muestra únicamente la tabla elegida (public_sheet_id).
-- Lo pagado pasa a ser de la tabla entera, no de cada trabajo.

create table public.crm_work_sheets (
  id          uuid primary key default gen_random_uuid(),
  created_at  timestamptz not null default now(),
  user_id     uuid not null references auth.users(id) on delete cascade,
  name        text not null check (length(btrim(name)) between 1 and 80),
  payment_url text check (payment_url ~* '^https?://' and length(payment_url) <= 2000),
  closed_at   timestamptz,
  paid_at     timestamptz,
  -- Tarifas congeladas al cerrar: cambiar una tarifa después no altera una tabla cerrada
  rates       jsonb,
  constraint crm_work_sheets_closed check ((closed_at is null) = (rates is null) and (paid_at is null or closed_at is not null))
);
create index crm_work_sheets_user_id_idx on public.crm_work_sheets (user_id);

alter table public.crm_work_sheets enable row level security;
create policy "Solo superadmin crm_work_sheets" on public.crm_work_sheets for all to authenticated
  using (public.is_acrosoft_admin() and auth.uid() = user_id)
  with check (public.is_acrosoft_admin() and auth.uid() = user_id);
create policy "cuenta_activa" on public.crm_work_sheets as restrictive for all to authenticated
  using ((select public.current_account_id()) is null or user_id = (select public.current_account_id()))
  with check ((select public.current_account_id()) is null or user_id = (select public.current_account_id()));
revoke all on public.crm_work_sheets from anon;

alter table public.crm_work_entries
  add column sheet_id uuid references public.crm_work_sheets(id) on delete cascade;
-- Los trabajos que ya existían pasan a una primera tabla
insert into public.crm_work_sheets (user_id, name) select distinct user_id, 'Tabla 1' from public.crm_work_entries;
update public.crm_work_entries e set sheet_id = s.id from public.crm_work_sheets s where s.user_id = e.user_id;
alter table public.crm_work_entries
  alter column sheet_id set not null,
  drop column paid_at;
create index crm_work_entries_sheet_id_idx on public.crm_work_entries (sheet_id);

alter table public.crm_work_statements
  add column public_sheet_id uuid references public.crm_work_sheets(id) on delete set null,
  drop column payment_url;
create index crm_work_statements_public_sheet_idx on public.crm_work_statements (public_sheet_id);

-- Solo la tabla elegida. Pública a propósito: la llave es el token. No devuelve ids ni nada de las otras tablas.
create or replace function public.get_work_statement(p_token text)
returns jsonb
language sql stable security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'name', t.name,
    'paid', t.paid_at is not null,
    'payment_url', case when t.paid_at is null then t.payment_url end,
    'entries', coalesce((
      select jsonb_agg(jsonb_build_object(
        'work_date', e.work_date, 'job', e.job, 'description', e.description,
        'kind', e.kind, 'minutes', e.minutes, 'amount', e.amount
      ) order by e.work_date desc, e.created_at desc, e.id)
      from public.crm_work_entries e
      where e.sheet_id = t.id
    ), '[]'::jsonb),
    'rates', coalesce(t.rates, (
      select jsonb_agg(jsonb_build_object(
        'year', r.year, 'normal_rate', r.normal_rate, 'overtime_rate', r.overtime_rate) order by r.year)
      from public.crm_work_rates r
      where r.user_id = t.user_id and exists (
        select 1 from public.crm_work_entries e
        where e.sheet_id = t.id and e.kind <> 'project' and extract(year from e.work_date) = r.year)
    ), '[]'::jsonb)
  )
  from public.crm_work_statements s
  join public.crm_work_sheets t on t.id = s.public_sheet_id and t.user_id = s.user_id
  where s.public_token = p_token
$$;
