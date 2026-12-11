-- Comunicaciones (antes WhatsApp IA): historial de SMS, correos y WhatsApp sin chat, por persona.
--
-- Hasta hoy los SMS y correos de Automatizaciones no dejaban copia. Desde ahora cada envío (y cada SMS recibido) queda
-- en crm_comm_messages y se ve en el hilo de la persona junto a sus WhatsApp. La persona se reconoce por su teléfono
-- (solo dígitos, con código de país); el correo solo agrupa cuando no hay teléfono.
--
-- Solo el superadmin lee esta tabla. Escriben las Edge Functions con la service key (run-automations,
-- twilio-sms-webhook, comm-send-email).

create table if not exists public.crm_comm_messages (
  id            uuid primary key default gen_random_uuid(),
  created_at    timestamptz not null default now(),
  channel       text not null check (channel in ('sms', 'email', 'whatsapp')),
  direction     text not null check (direction in ('out', 'in')),
  -- Cuenta (principal o subcuenta) desde la que salió; null en los recibidos.
  account_id    uuid,
  contact_id    uuid references public.crm_contacts(id) on delete set null,
  -- Solo dígitos con código de país (comm_phone_key). Null si se envió solo a un correo.
  phone         text,
  email         text,
  subject       text,
  body          text not null default '',
  status        text not null default 'sent' check (status in ('sent', 'failed', 'received')),
  error         text,
  source        text not null default 'automation' check (source in ('automation', 'manual', 'inbound')),
  automation_id uuid,
  provider_id   text
);

create index if not exists crm_comm_messages_phone_idx on public.crm_comm_messages (phone, created_at desc);
create index if not exists crm_comm_messages_email_idx on public.crm_comm_messages (email, created_at desc);

alter table public.crm_comm_messages enable row level security;

drop policy if exists "Superadmin lee comunicaciones" on public.crm_comm_messages;
create policy "Superadmin lee comunicaciones" on public.crm_comm_messages
  for select to authenticated using (public.is_acrosoft_admin());

-- Hilo en vivo en el CRM
do $$ begin
  alter publication supabase_realtime add table public.crm_comm_messages;
exception when duplicate_object then null; end $$;

-- ─── Teléfono → clave de persona ─────────────────────────────────────────────────────────────────
-- Solo dígitos; 10 dígitos = EE. UU./Canadá sin el 1. Con letras es un BSUID de WhatsApp («PE.8902…»), no un teléfono.
create or replace function public.comm_phone_key(p text)
returns text language sql immutable as $$
  select case
           when p ~ '[A-Za-z]' then null
           when length(d) = 10 then '1' || d
           when length(d) between 7 and 15 then d
         end
    from (select regexp_replace(coalesce(p, ''), '\D', '', 'g') as d) x;
$$;

-- ─── Cuentas del superadmin: la principal y sus subcuentas ──────────────────────────────────────
create or replace function public.comm_accounts()
returns table (account_id uuid, account_name text, is_main boolean)
language sql stable security definer set search_path = public as $$
  select a.id, coalesce(nullif(trim(bp.business_name), ''), 'Principal'), true
    from (select public.get_admin_user_id() as id) a
    left join public.crm_business_profile bp on bp.user_id = a.id
   where public.is_acrosoft_admin()
  union all
  select ca.client_user_id, coalesce(nullif(trim(bp.business_name), ''), ca.client_email, 'Subcuenta'), false
    from public.crm_client_accounts ca
    left join public.crm_business_profile bp on bp.user_id = ca.client_user_id
   where public.is_acrosoft_admin()
     and ca.admin_user_id = public.get_admin_user_id()
     and ca.deleted_at is null
     and ca.client_user_id is not null;
$$;

-- Teléfonos y correo del propio superadmin: sus avisos no forman hilos.
create or replace function public.comm_admin_keys()
returns text[] language sql stable security definer set search_path = public, auth as $$
  select array_remove(array[
           public.comm_phone_key(bp.contact_phone),
           public.comm_phone_key(bp.whatsapp),
           'email:' || lower((select email from auth.users where id = public.get_admin_user_id()))
         ], null)
    from (select public.get_admin_user_id() as id) a
    left join public.crm_business_profile bp on bp.user_id = a.id;
$$;

-- ─── Quién es cada persona: fichas de contacto y dueños de subcuenta con ese teléfono o correo ───
-- Solo para las claves que tienen alguna comunicación (chat de WhatsApp del superadmin o crm_comm_messages).
create or replace function public.comm_people()
returns table (key text, kind text, account_id uuid, account_name text, is_main boolean,
               contact_id uuid, name text, email text, phone text)
language sql stable security definer set search_path = public as $$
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
  select k.k, 'owner', a.account_id, a.account_name, false,
         null, nullif(trim(concat_ws(' ', bp.first_name, bp.last_name)), ''), bp.contact_email, coalesce(bp.contact_phone, bp.whatsapp)
    from accounts a
    join public.crm_business_profile bp on bp.user_id = a.account_id
    join phone_keys k on k.k in (public.comm_phone_key(bp.contact_phone), public.comm_phone_key(bp.whatsapp))
   where not a.is_main;
$$;

-- ─── Personas con SMS / correo / WhatsApp pero sin chat de WhatsApp ──────────────────────────────
create or replace function public.comm_threads_extra()
returns table (key text, phone text, email text, last_at timestamptz, last_channel text, last_direction text,
               last_subject text, last_body text, total bigint)
language sql stable security definer set search_path = public as $$
  with m as (
    select coalesce(cm.phone, 'email:' || lower(cm.email)) as k, cm.*
      from public.crm_comm_messages cm
     where public.is_acrosoft_admin()
       and (cm.phone is not null or cm.email is not null)
  ),
  filtered as (
    select * from m
     where not (m.k = any (public.comm_admin_keys()))
       and (m.phone is null or not exists (
             select 1 from public.crm_wa_conversations c
              where c.user_id = public.get_admin_user_id()
                and public.comm_phone_key(c.phone) = m.phone))
  )
  select distinct on (f.k) f.k, f.phone, lower(f.email), f.created_at, f.channel, f.direction, f.subject, f.body,
         count(*) over (partition by f.k)
    from filtered f
   order by f.k, f.created_at desc;
$$;

-- ─── Números que respondieron STOP a los SMS ─────────────────────────────────────────────────────
create or replace function public.comm_sms_opt_outs()
returns table (key text, opted_out_at timestamptz)
language sql stable security definer set search_path = public as $$
  select public.comm_phone_key(r.phone), r.opted_out_at
    from public.crm_sms_recipients r
   where public.is_acrosoft_admin() and r.opted_out_at is not null;
$$;

revoke all on function public.comm_accounts() from public, anon;
-- Solo la usan las funciones de arriba (security definer): nadie la llama directo.
revoke all on function public.comm_admin_keys() from public, anon, authenticated;
revoke all on function public.comm_people() from public, anon;
revoke all on function public.comm_threads_extra() from public, anon;
revoke all on function public.comm_sms_opt_outs() from public, anon;
grant execute on function public.comm_accounts() to authenticated;
grant execute on function public.comm_people() to authenticated;
grant execute on function public.comm_threads_extra() to authenticated;
grant execute on function public.comm_sms_opt_outs() to authenticated;
