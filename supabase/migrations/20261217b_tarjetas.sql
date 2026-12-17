-- Tarjetas (formulario público /tarjeta): un cliente deja la tarjeta que quiere usar como método de pago de sus anuncios
-- (Facebook / Google) y el superadmin la agrega luego a las cuentas publicitarias.
--
-- Seguridad:
--  · Número, vencimiento, CVV, ZIP y nombre de la tarjeta NUNCA se guardan en claro: la Edge Function card-submit los cifra (AES-256-GCM, llave en
--    los secretos de la función) y aquí solo queda `vault`. En claro solo hay datos para reconocerla: marca y últimos 4.
--  · Las filas las crea únicamente la Edge Function (service role). El superadmin solo puede VER (sin la columna vault) y BORRAR; descifrar y marcar
--    «agregada» pasa por la Edge Function card-vault, que exige ser el superadmin.
--  · Al marcarla agregada, o a los 14 días como máximo, `vault` se borra (la fila queda como recibo: cliente, marca, últimos 4).

create table public.crm_card_submissions (
  id               uuid primary key default gen_random_uuid(), -- lo fija la función: es el «dato autenticado» del cifrado
  created_at       timestamptz not null default now(),
  user_id          uuid not null references auth.users(id) on delete cascade,
  client_name      text not null check (length(btrim(client_name)) between 1 and 120),
  business         text not null default '' check (length(business) <= 120),
  contact          text not null default '' check (length(contact) <= 40),
  platform         text not null check (platform in ('facebook', 'google', 'ambas')),
  brand            text not null check (brand in ('visa', 'mastercard', 'amex', 'discover', 'other')),
  last4            text not null check (last4 ~ '^[0-9]{4}$'),
  vault            text check (vault is null or length(vault) <= 4000), -- tarjeta cifrada; null cuando ya se borró
  status           text not null default 'pending' check (status in ('pending', 'added')),
  purged_at        timestamptz,                                          -- cuándo se borró `vault`
  last_revealed_at timestamptz,
  reveal_count     integer not null default 0
);
create index crm_card_submissions_user_created_idx on public.crm_card_submissions (user_id, created_at desc);

alter table public.crm_card_submissions enable row level security;

-- Solo el superadmin, solo lo suyo, y solo leer / borrar (no hay policy de insert ni de update: eso lo hace la función con service role)
create policy "Superadmin ve sus tarjetas" on public.crm_card_submissions for select to authenticated
  using (public.is_acrosoft_admin() and auth.uid() = user_id);
create policy "Superadmin borra sus tarjetas" on public.crm_card_submissions for delete to authenticated
  using (public.is_acrosoft_admin() and auth.uid() = user_id);

-- Dentro de una subcuenta no se ve nada de la cuenta principal (nunca concede acceso)
create policy "cuenta_activa" on public.crm_card_submissions as restrictive for all to authenticated
  using ((select public.current_account_id()) is null or user_id = (select public.current_account_id()))
  with check ((select public.current_account_id()) is null or user_id = (select public.current_account_id()));

-- Permisos por columna: ni el navegador del superadmin recibe `vault` (el texto cifrado), solo la Edge Function lo toca.
revoke all on public.crm_card_submissions from anon, authenticated;
grant select (id, created_at, user_id, client_name, business, contact, platform, brand, last4, status, purged_at, last_revealed_at, reveal_count)
  on public.crm_card_submissions to authenticated;
grant delete on public.crm_card_submissions to authenticated;

-- Borrado automático: las que nadie marcó como agregada pierden el texto cifrado a los 14 días.
create or replace function public.purge_card_vaults() returns integer
language plpgsql security definer set search_path = public as $$
declare n integer;
begin
  update public.crm_card_submissions
     set vault = null, purged_at = now()
   where vault is not null and created_at < now() - interval '14 days';
  get diagnostics n = row_count;
  return n;
end $$;
revoke all on function public.purge_card_vaults() from public, anon, authenticated;

select cron.unschedule('purge-card-vaults') where exists (select 1 from cron.job where jobname = 'purge-card-vaults');
select cron.schedule('purge-card-vaults', '40 3 * * *', $$ select public.purge_card_vaults() $$);
