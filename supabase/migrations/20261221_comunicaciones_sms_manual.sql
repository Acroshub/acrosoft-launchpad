-- SMS escritos a mano desde Comunicaciones (Edge Function comm-send-sms).
-- El toll-free de Acros Software LLC se verificó para avisos de citas, así que no se le escribe a cualquiera:
-- esta función dice por qué SÍ se le puede escribir a un número (clave = solo dígitos con código de país), o null.
--   inbound : esa persona ya respondió o escribió un SMS al número (conversación que ella empezó)
--   sent    : ya se le envió un SMS (las automatizaciones solo envían a quien aceptó o a dueños)
--   consent : es un contacto que marcó recibir SMS al agendar, con ese mismo teléfono
--   owner   : es el dueño (teléfono de Mi Cuenta) de la cuenta principal o de una subcuenta
-- Solo la usa la Edge Function (service_role); a quien se dio de baja (STOP) se le bloquea aparte.

create or replace function public.comm_sms_basis(p_key text)
returns text language sql stable security definer set search_path = public as $$
  select case
    when exists (
      select 1 from public.crm_comm_messages m
       where m.phone = p_key and m.channel = 'sms' and m.direction = 'in'
    ) then 'inbound'
    when exists (
      select 1 from public.crm_sms_recipients r
       where r.phone = '+' || p_key and r.first_sent_at is not null
    ) then 'sent'
    when exists (
      select 1 from public.crm_contacts c
       where public.comm_phone_key(c.phone) = p_key
         and public.comm_phone_key(c.custom_fields -> '_sms_consent' ->> 'phone') = p_key
    ) then 'consent'
    when exists (
      select 1 from public.crm_business_profile bp
       where public.comm_phone_key(bp.contact_phone) = p_key
         and (
           bp.user_id = public.get_admin_user_id()
           or bp.user_id in (
             select ca.client_user_id from public.crm_client_accounts ca
              where ca.admin_user_id = public.get_admin_user_id()
                and ca.deleted_at is null and ca.client_user_id is not null
           )
         )
    ) then 'owner'
  end;
$$;

revoke all on function public.comm_sms_basis(text) from public, anon, authenticated;
grant execute on function public.comm_sms_basis(text) to service_role;
