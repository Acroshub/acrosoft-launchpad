-- Rentabilidad: calculadora del superadmin en su cuenta principal (ni subcuentas ni staff).
-- Costos operativos: cuentan cada mes desde start_month hasta end_month (vacío = sigue);
-- los anuales cuentan 1/12 cada mes.
-- Las ventas salen del registro de Ventas (crm_sales); aquí solo se guarda el margen real de
-- cada una (después de comisiones, etc.). Sin margen guardado, la venta cuenta al 100 %.

create table public.crm_operating_costs (
  id         uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  user_id    uuid not null references auth.users(id) on delete cascade,
  name       text not null default '',
  unit_cost  numeric(14,2) not null default 0 check (unit_cost >= 0),
  units      numeric(12,2) not null default 1 check (units >= 0),
  frequency  text not null default 'monthly' check (frequency in ('monthly', 'annual')),
  currency   text not null default 'USD' check (currency in ('USD', 'BOB')),
  position   integer not null default 0,
  start_month date not null default date_trunc('month', now())::date check (extract(day from start_month) = 1),
  end_month   date check (end_month is null or (extract(day from end_month) = 1 and end_month >= start_month))
);
create index crm_operating_costs_user_id_idx on public.crm_operating_costs (user_id);

create table public.crm_sale_margins (
  sale_id     uuid primary key references public.crm_sales(id) on delete cascade,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  user_id     uuid not null references auth.users(id) on delete cascade,
  -- pct = % del monto de la venta; amount = lo que queda en dinero
  margin_type text not null default 'pct' check (margin_type in ('pct', 'amount')),
  margin      numeric(14,2) not null default 100 check (margin >= 0),
  note        text not null default ''
);
create index crm_sale_margins_user_id_idx on public.crm_sale_margins (user_id);

alter table public.crm_operating_costs enable row level security;
alter table public.crm_sale_margins enable row level security;

-- ─── Políticas (las mismas que Tareas) ────────────────────────────────────────

do $$
declare t text;
begin
  foreach t in array array['crm_operating_costs', 'crm_sale_margins'] loop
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

-- Nadie anónimo
revoke all on public.crm_operating_costs, public.crm_sale_margins from anon;
