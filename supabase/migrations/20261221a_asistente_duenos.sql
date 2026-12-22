-- Asistente IA para los dueños de subcuenta (2026-12-21).
--
-- Los avisos de citas a los dueños salen del WhatsApp del superadmin, así que sus respuestas llegan a esa bandeja.
-- Cuando escribe el dueño de una subcuenta activa, responde el asistente (función owner-assistant) con los datos
-- de SU cuenta y nada más. Qué cuenta es lo decide esta función por el teléfono, nunca el modelo.
--
-- Teléfono del dueño = Mi Cuenta (contact_phone) o su WhatsApp de Mi Negocio, comparados con comm_phone_key (lo
-- mismo que usa Comunicaciones para el «Dueño · …»). Si el número coincide con más de una cuenta no se elige
-- ninguna: el asistente no adivina de quién son los datos.

create or replace function public.wa_owner_account(p_tenant uuid, p_phone text)
returns uuid
language sql
stable
security definer
set search_path = public
as $$
  with k as (select public.comm_phone_key(p_phone) as key),
  hits as (
    select distinct a.client_user_id
      from public.crm_client_accounts a
      join public.crm_business_profile bp on bp.user_id = a.client_user_id
      cross join k
     where k.key is not null
       and a.admin_user_id = p_tenant
       and a.status = 'active'
       and a.deleted_at is null
       and a.client_user_id is not null
       and k.key in (public.comm_phone_key(bp.contact_phone), public.comm_phone_key(bp.whatsapp))
  )
  select case when (select count(*) from hits) = 1 then (select client_user_id from hits) end;
$$;

revoke all on function public.wa_owner_account(uuid, text) from public, anon, authenticated;
grant execute on function public.wa_owner_account(uuid, text) to service_role;
