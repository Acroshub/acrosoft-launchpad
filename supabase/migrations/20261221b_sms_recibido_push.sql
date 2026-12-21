-- Push al superadmin cuando alguien manda un SMS al número de Twilio (igual que con WhatsApp).
-- twilio-sms-webhook emite el evento «sms_received» y una automatización de partida lo convierte en push; se puede
-- pausar o editar desde Automatizaciones.

-- ¿Quién escribió? Para el título del push. Busca el teléfono (clave = solo dígitos con código de país) entre los
-- contactos de la cuenta principal y las subcuentas del superadmin (primero la principal, luego el más reciente) y,
-- si no hay ficha, entre los dueños de cuenta. Solo la usa la Edge Function (service_role).
create or replace function public.comm_sms_sender(p_key text)
returns table (contact_id uuid, name text)
language sql stable security definer set search_path = public as $$
  with accts as (
    select public.get_admin_user_id() as id
    union
    select ca.client_user_id from public.crm_client_accounts ca
     where ca.admin_user_id = public.get_admin_user_id()
       and ca.deleted_at is null and ca.client_user_id is not null
  ),
  hits as (
    select ct.id as contact_id, nullif(trim(ct.name), '') as name,
           0 as prio, (ct.user_id = public.get_admin_user_id()) as is_main, ct.created_at as at
      from public.crm_contacts ct
     where ct.user_id in (select id from accts)
       and public.comm_phone_key(ct.phone) = p_key
    union all
    select null::uuid, nullif(trim(concat_ws(' ', bp.first_name, bp.last_name)), ''),
           1, false, now()
      from public.crm_business_profile bp
     where bp.user_id in (select id from accts)
       and p_key in (public.comm_phone_key(bp.contact_phone), public.comm_phone_key(bp.whatsapp))
  )
  select h.contact_id, h.name from hits h
   order by h.prio, h.is_main desc, h.at desc
   limit 1;
$$;

revoke all on function public.comm_sms_sender(text) from public, anon, authenticated;
grant execute on function public.comm_sms_sender(text) to service_role;

-- Automatización de partida (cuenta principal): push al superadmin con quién escribe y el texto.
insert into public.crm_automations (user_id, name, status, activated_at, triggers, steps)
select public.get_admin_user_id(),
       'SMS nuevo en Comunicaciones',
       'active',
       now(),
       '[{"id":"t1","type":"sms_received","config":{}}]'::jsonb,
       $j$[{"id":"s1","type":"push","to":["superadmin"],"title":"💬 SMS · {{mensaje.remitente}}","body":"{{mensaje.texto}}","url":"/crm"}]$j$::jsonb
 where public.get_admin_user_id() is not null
   and not exists (
     select 1 from public.crm_automations a
      where a.user_id = public.get_admin_user_id()
        and a.triggers @> '[{"type":"sms_received"}]'::jsonb
   );
