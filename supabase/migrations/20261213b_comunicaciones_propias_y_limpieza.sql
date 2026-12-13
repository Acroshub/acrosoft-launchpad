-- Comunicaciones: lo que se le envía al propio superadmin (WhatsApp, SMS, correo y push) se ve en un hilo suyo, y el
-- historial se limpia solo una vez al mes (lo de más de 30 días). Los chats de WhatsApp no se tocan.

-- 1. Canal «push» y origen «system» (avisos fijos: recordatorios, alertas críticas).
alter table public.crm_comm_messages drop constraint crm_comm_messages_channel_check;
alter table public.crm_comm_messages add constraint crm_comm_messages_channel_check
  check (channel = any (array['sms', 'email', 'whatsapp', 'push']));
alter table public.crm_comm_messages drop constraint crm_comm_messages_source_check;
alter table public.crm_comm_messages add constraint crm_comm_messages_source_check
  check (source = any (array['automation', 'manual', 'inbound', 'system']));

-- 2. Push al superadmin → su hilo (por el teléfono de su Mi Cuenta; sin teléfono, por su correo). Lo llama push.ts
--    después de cada envío; si el superadmin no está entre los destinatarios no guarda nada.
create or replace function public.comm_log_push(
  p_user_ids uuid[], p_title text, p_body text, p_ok boolean, p_error text,
  p_source text, p_automation_id uuid, p_account_id uuid
) returns void
language plpgsql
security definer
set search_path to 'public', 'auth'
as $$
declare v_admin uuid := public.get_admin_user_id(); v_phone text; v_email text;
begin
  if v_admin is null or (p_user_ids is not null and not (v_admin = any (p_user_ids))) then
    return;
  end if;
  select public.comm_phone_key(coalesce(nullif(bp.contact_phone, ''), bp.whatsapp)) into v_phone
    from public.crm_business_profile bp where bp.user_id = v_admin;
  if v_phone is null then
    select lower(email) into v_email from auth.users where id = v_admin;
  end if;
  if v_phone is null and v_email is null then
    return;
  end if;
  insert into public.crm_comm_messages (channel, direction, source, account_id, phone, email, subject, body, status, error, automation_id)
  values ('push', 'out', case when p_source = 'automation' then 'automation' else 'system' end,
          coalesce(p_account_id, v_admin), v_phone, v_email, nullif(left(p_title, 200), ''),
          coalesce(nullif(p_body, ''), p_title, ''), case when p_ok then 'sent' else 'failed' end,
          case when p_ok then null else left(p_error, 300) end, p_automation_id);
end; $$;

revoke all on function public.comm_log_push(uuid[], text, text, boolean, text, text, uuid, uuid) from public, anon, authenticated;
grant execute on function public.comm_log_push(uuid[], text, text, boolean, text, text, uuid, uuid) to service_role;

-- 3. La lista de hilos ya no esconde los del propio superadmin.
create or replace function public.comm_threads_extra()
returns table(key text, phone text, email text, last_at timestamptz, last_channel text, last_direction text,
              last_subject text, last_body text, total bigint)
language sql
stable security definer
set search_path to 'public'
as $$
  with m as (
    select coalesce(cm.phone, 'email:' || lower(cm.email)) as k, cm.*
      from public.crm_comm_messages cm
     where public.is_acrosoft_admin()
       and (cm.phone is not null or cm.email is not null)
  ),
  filtered as (
    select * from m
     where m.phone is null or not exists (
             select 1 from public.crm_wa_conversations c
              where c.user_id = public.get_admin_user_id()
                and public.comm_phone_key(c.phone) = m.phone)
  )
  select distinct on (f.k) f.k, f.phone, lower(f.email), f.created_at, f.channel, f.direction, f.subject, f.body,
         count(*) over (partition by f.k)
    from filtered f
   order by f.k, f.created_at desc;
$$;

-- 4. Fichas: el dueño de la cuenta principal (el superadmin) también, para que su hilo lleve su nombre.
create or replace function public.comm_people()
returns table(key text, kind text, account_id uuid, account_name text, is_main boolean, contact_id uuid,
              name text, email text, phone text)
language sql
stable security definer
set search_path to 'public'
as $$
  with accounts as (select * from public.comm_accounts()),
  phone_keys as (
    select public.comm_phone_key(c.phone) as k
      from public.crm_wa_conversations c
     where c.user_id = public.get_admin_user_id()
    union
    select m.phone from public.crm_comm_messages m where m.phone is not null
  ),
  email_keys as (
    select distinct lower(m.email) as e from public.crm_comm_messages m where m.phone is null and m.email is not null
  )
  select public.comm_phone_key(ct.phone), 'contact', a.account_id, a.account_name, a.is_main,
         ct.id, ct.name, ct.email, ct.phone
    from public.crm_contacts ct
    join accounts a on a.account_id = ct.user_id
   where public.comm_phone_key(ct.phone) in (select k from phone_keys where k is not null)
  union all
  select 'email:' || lower(ct.email), 'contact', a.account_id, a.account_name, a.is_main,
         ct.id, ct.name, ct.email, ct.phone
    from public.crm_contacts ct
    join accounts a on a.account_id = ct.user_id
   where public.comm_phone_key(ct.phone) is null
     and lower(ct.email) in (select e from email_keys)
  union all
  select k.k, 'owner', a.account_id, a.account_name, a.is_main,
         null, nullif(trim(concat_ws(' ', bp.first_name, bp.last_name)), ''), bp.contact_email, coalesce(bp.contact_phone, bp.whatsapp)
    from accounts a
    join public.crm_business_profile bp on bp.user_id = a.account_id
    join phone_keys k on k.k in (public.comm_phone_key(bp.contact_phone), public.comm_phone_key(bp.whatsapp));
$$;

-- 5. Limpieza mensual del historial de Comunicaciones: el día 1 a las 04:15 UTC se borra lo de más de 30 días.
select cron.unschedule('cleanup-comm-messages') where exists (select 1 from cron.job where jobname = 'cleanup-comm-messages');
select cron.schedule('cleanup-comm-messages', '15 4 1 * *',
  $$ delete from public.crm_comm_messages where created_at < now() - interval '30 days' $$);
