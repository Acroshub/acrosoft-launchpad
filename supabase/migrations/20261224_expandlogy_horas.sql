-- Expandlogy: registro de trabajos (por hora normal, hora extra o por proyecto), tarifas por año y
-- estado de cuenta público de solo lectura con botón de pago.
-- Solo el superadmin en su cuenta principal (ni subcuentas ni staff). Mismas reglas que Tareas / Ad Accounts.

create table public.crm_work_entries (
  id          uuid primary key default gen_random_uuid(),
  created_at  timestamptz not null default now(),
  user_id     uuid not null references auth.users(id) on delete cascade,
  work_date   date not null,
  job         text not null check (length(btrim(job)) between 1 and 160),
  description text not null default '' check (length(description) <= 2000),
  kind        text not null check (kind in ('normal', 'overtime', 'project')),
  -- Por hora: minutos trabajados (el dinero sale de la tarifa del año). Por proyecto: monto cerrado.
  minutes     integer check (minutes between 1 and 60000),
  amount      numeric(12, 2) check (amount > 0),
  paid_at     timestamptz,
  constraint crm_work_entries_kind_values check (
    (kind = 'project' and amount is not null and minutes is null)
    or (kind <> 'project' and minutes is not null and amount is null)
  )
);
create index crm_work_entries_user_date_idx on public.crm_work_entries (user_id, work_date desc);

create table public.crm_work_rates (
  user_id       uuid not null references auth.users(id) on delete cascade,
  year          integer not null check (year between 2020 and 2100),
  normal_rate   numeric(10, 2) check (normal_rate > 0),
  overtime_rate numeric(10, 2) check (overtime_rate > 0),
  primary key (user_id, year)
);

create table public.crm_work_statements (
  user_id      uuid primary key references auth.users(id) on delete cascade,
  -- null = link público apagado
  public_token text unique check (public_token ~ '^[0-9a-f]{32}$'),
  payment_url  text check (payment_url ~* '^https?://' and length(payment_url) <= 2000)
);

alter table public.crm_work_entries    enable row level security;
alter table public.crm_work_rates      enable row level security;
alter table public.crm_work_statements enable row level security;

do $$
declare t text;
begin
  foreach t in array array['crm_work_entries', 'crm_work_rates', 'crm_work_statements'] loop
    execute format('create policy "Solo superadmin %1$s" on public.%1$I for all to authenticated
      using (public.is_acrosoft_admin() and auth.uid() = user_id)
      with check (public.is_acrosoft_admin() and auth.uid() = user_id)', t);

    execute format('create policy "cuenta_activa" on public.%I as restrictive for all to authenticated
      using ((select public.current_account_id()) is null or user_id = (select public.current_account_id()))
      with check ((select public.current_account_id()) is null or user_id = (select public.current_account_id()))', t);
  end loop;
end $$;

revoke all on public.crm_work_entries, public.crm_work_rates, public.crm_work_statements from anon;

-- Lo único que ve quien tiene el link: lo pendiente de pago, las tarifas de esos años y el link de pago.
-- Pública a propósito: la llave es el token (128 bits aleatorios). No devuelve ids ni datos de la cuenta.
create function public.get_work_statement(p_token text)
returns jsonb
language sql stable security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'payment_url', s.payment_url,
    'entries', coalesce((
      select jsonb_agg(jsonb_build_object(
        'work_date', e.work_date, 'job', e.job, 'description', e.description,
        'kind', e.kind, 'minutes', e.minutes, 'amount', e.amount
      ) order by e.work_date desc, e.created_at desc, e.id)
      from public.crm_work_entries e
      where e.user_id = s.user_id and e.paid_at is null
    ), '[]'::jsonb),
    'rates', coalesce((
      select jsonb_agg(jsonb_build_object(
        'year', r.year, 'normal_rate', r.normal_rate, 'overtime_rate', r.overtime_rate) order by r.year)
      from public.crm_work_rates r
      where r.user_id = s.user_id and exists (
        select 1 from public.crm_work_entries e
        where e.user_id = s.user_id and e.paid_at is null and e.kind <> 'project'
          and extract(year from e.work_date) = r.year)
    ), '[]'::jsonb)
  )
  from public.crm_work_statements s
  where s.public_token = p_token
$$;
revoke all on function public.get_work_statement(text) from public;
grant execute on function public.get_work_statement(text) to anon, authenticated;
