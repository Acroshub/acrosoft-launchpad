-- Pausar / reactivar una cuenta SaaS (2026-12-22).
--
-- Una cuenta solo se pausa y se reactiva a mano, con los botones de la ficha del contacto. No depende de planes, fechas
-- ni ventas. Antes el navegador hacía dos UPDATE sueltos (crm_saas_access y crm_client_accounts) sin mirar si el segundo
-- fallaba: la ficha podía decir «Activo» con el cliente bloqueado, o al revés. Aquí van juntos: o cambian los dos o ninguno.
--
-- SECURITY INVOKER a propósito: valen las políticas de cada tabla y crm_client_accounts_guard, que solo deja reactivar
-- al admin dueño de la cuenta.
create or replace function public.set_saas_paused(p_contact_id uuid, p_paused boolean)
returns void
language plpgsql
security invoker
set search_path = public
as $$
begin
  if p_contact_id is null or p_paused is null then
    raise exception 'Faltan datos';
  end if;

  update public.crm_saas_access
     set status = case when p_paused then 'suspended' else 'active' end, updated_at = now()
   where contact_id = p_contact_id;
  if not found then raise exception 'Este contacto no tiene acceso SaaS'; end if;

  update public.crm_client_accounts
     set status = case when p_paused then 'disabled' else 'active' end,
         disabled_at = case when p_paused then now() end
   where contact_id = p_contact_id and admin_user_id = auth.uid() and deleted_at is null;
  if not found then raise exception 'Este contacto no tiene cuenta de cliente'; end if;
end;
$$;

revoke all on function public.set_saas_paused(uuid, boolean) from public, anon;
grant execute on function public.set_saas_paused(uuid, boolean) to authenticated;

-- ¿El número es del dueño de una subcuenta pausada? wa_owner_account solo devuelve cuentas activas, así que un dueño
-- pausado pasaba por un chat cualquiera y le contestaba el agente de ventas. Mismo criterio de teléfono que allí.
create or replace function public.wa_is_paused_owner(p_tenant uuid, p_phone text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
      from public.crm_client_accounts a
      join public.crm_business_profile bp on bp.user_id = a.client_user_id
     where public.comm_phone_key(p_phone) is not null
       and a.admin_user_id = p_tenant
       and a.status = 'disabled'
       and a.deleted_at is null
       and public.comm_phone_key(p_phone) in (public.comm_phone_key(bp.contact_phone), public.comm_phone_key(bp.whatsapp))
  );
$$;

revoke all on function public.wa_is_paused_owner(uuid, text) from public, anon, authenticated;
grant execute on function public.wa_is_paused_owner(uuid, text) to service_role;
