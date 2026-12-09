-- Automatizaciones (sección Comunicaciones): disparador + esperas + condiciones + acciones (push, email, WhatsApp, SMS).
-- Solo el superadmin las ve y edita, en su cuenta y dentro de sus subcuentas. El motor es la Edge Function
-- run-automations (cron cada minuto y llamada directa al emitir eventos desde otras funciones).
--
-- OJO: los triggers de abajo leen columnas de crm_appointments (status, date, hour, minute, calendar_id, contact_id),
-- crm_contacts (tags) y crm_sales (contact_id). Antes de dropear o renombrar alguna, revisar estas funciones.

-- ─── Tablas ──────────────────────────────────────────────────────────────────────────────────────

create table if not exists public.crm_automations (
  id             uuid primary key default gen_random_uuid(),
  user_id        uuid not null references auth.users(id) on delete cascade,
  name           text not null default 'Nueva automatización',
  status         text not null default 'draft' check (status in ('draft', 'active', 'paused')),
  trigger_type   text,
  trigger_config jsonb not null default '{}'::jsonb,
  steps          jsonb not null default '[]'::jsonb,
  activated_at   timestamptz,
  runs_count     integer not null default 0,
  last_run_at    timestamptz,
  errors_count   integer not null default 0,
  last_error     text,
  last_error_at  timestamptz,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);
create index if not exists crm_automations_lookup on public.crm_automations (user_id, status, trigger_type);

-- Eventos pendientes de convertir en ejecuciones. Se borran al procesarse (no es un historial).
create table if not exists public.crm_automation_events (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null,
  type         text not null,
  contact_id   uuid,
  payload      jsonb not null default '{}'::jsonb,
  created_at   timestamptz not null default now(),
  locked_until timestamptz,
  attempts     integer not null default 0
);
create index if not exists crm_automation_events_created on public.crm_automation_events (created_at);

-- Ejecuciones en curso (una por disparo). Llevan una copia de los pasos: editar la automatización no
-- descoloca a quien ya va por la mitad. Se borran al terminar.
create table if not exists public.crm_automation_runs (
  id            uuid primary key default gen_random_uuid(),
  automation_id uuid not null references public.crm_automations(id) on delete cascade,
  user_id       uuid not null,
  contact_id    uuid,
  payload       jsonb not null default '{}'::jsonb,
  steps         jsonb not null,
  cursor        jsonb not null default '[0]'::jsonb,
  status        text not null default 'running' check (status in ('running', 'waiting')),
  wake_at       timestamptz not null default now(),
  locked_until  timestamptz,
  created_at    timestamptz not null default now()
);
create index if not exists crm_automation_runs_wake on public.crm_automation_runs (wake_at);
create index if not exists crm_automation_runs_automation on public.crm_automation_runs (automation_id);

-- Disparos por tiempo ya hechos (antes/después de la cita, repetición semanal): evita repetirlos.
create table if not exists public.crm_automation_fired (
  automation_id uuid not null references public.crm_automations(id) on delete cascade,
  ref_key       text not null,
  fired_at      timestamptz not null default now(),
  primary key (automation_id, ref_key)
);

-- ─── Seguridad: solo el superadmin ───────────────────────────────────────────────────────────────

alter table public.crm_automations       enable row level security;
alter table public.crm_automation_events enable row level security;
alter table public.crm_automation_runs   enable row level security;
alter table public.crm_automation_fired  enable row level security;
-- events / runs / fired: sin policies → solo el service role (el motor).

drop policy if exists "superadmin_automatizaciones" on public.crm_automations;
create policy "superadmin_automatizaciones" on public.crm_automations for all to authenticated
  using (public.is_acrosoft_admin() and (user_id = auth.uid() or public.is_my_subaccount(user_id)))
  with check (public.is_acrosoft_admin() and (user_id = auth.uid() or public.is_my_subaccount(user_id)));

drop policy if exists "cuenta_activa" on public.crm_automations;
create policy "cuenta_activa" on public.crm_automations as restrictive for all to authenticated
  using ((select public.current_account_id()) is null or user_id = (select public.current_account_id()))
  with check ((select public.current_account_id()) is null or user_id = (select public.current_account_id()));

-- updated_at y activated_at (desde cuándo cuenta para los disparos por tiempo).
create or replace function public._automation_touch()
returns trigger language plpgsql set search_path = public as $$
begin
  new.updated_at := now();
  if new.status = 'active' and (tg_op = 'INSERT' or old.status is distinct from 'active') then
    new.activated_at := now();
  end if;
  return new;
end $$;

drop trigger if exists automation_touch on public.crm_automations;
create trigger automation_touch before insert or update on public.crm_automations
  for each row execute function public._automation_touch();

-- ─── Emisión de eventos ──────────────────────────────────────────────────────────────────────────

-- Encola un evento solo si la cuenta tiene una automatización activa con ese disparador.
-- Nunca hace fallar la escritura que lo provocó.
create or replace function public._automation_emit(p_user uuid, p_type text, p_contact uuid, p_payload jsonb)
returns void language plpgsql security definer set search_path = public as $$
begin
  if p_user is null or p_type is null then return; end if;
  if not exists (select 1 from public.crm_automations
                  where user_id = p_user and status = 'active' and trigger_type = p_type) then
    return;
  end if;
  insert into public.crm_automation_events (user_id, type, contact_id, payload)
  values (p_user, p_type, p_contact, coalesce(p_payload, '{}'::jsonb));
exception when others then
  raise warning 'automation emit (%): %', p_type, sqlerrm;
end $$;

revoke all on function public._automation_emit(uuid, text, uuid, jsonb) from public, anon, authenticated;
grant execute on function public._automation_emit(uuid, text, uuid, jsonb) to service_role;

-- Citas: agendada / reprogramada / cancelada (cualquier origen: web, agente IA o el CRM).
create or replace function public._automation_on_appointment()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_payload jsonb;
begin
  v_payload := jsonb_build_object('appointment_id', new.id, 'calendar_id', new.calendar_id);
  if tg_op = 'INSERT' then
    if new.status = 'confirmed' then
      perform public._automation_emit(new.user_id, 'appointment_booked', new.contact_id, v_payload);
    end if;
  elsif new.status = 'cancelled' and old.status is distinct from 'cancelled' then
    perform public._automation_emit(new.user_id, 'appointment_cancelled', new.contact_id, v_payload);
  elsif new.status = 'confirmed'
    and (new.date, new.hour, coalesce(new.minute, 0)) is distinct from (old.date, old.hour, coalesce(old.minute, 0)) then
    perform public._automation_emit(new.user_id, 'appointment_rescheduled', new.contact_id, v_payload);
  end if;
  return null;
exception when others then
  raise warning 'automation appointment: %', sqlerrm;
  return null;
end $$;

drop trigger if exists automation_on_appointment on public.crm_appointments;
create trigger automation_on_appointment after insert or update on public.crm_appointments
  for each row execute function public._automation_on_appointment();

-- Contactos: creado / etiqueta añadida.
create or replace function public._automation_on_contact()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_tag text;
begin
  if tg_op = 'INSERT' then
    perform public._automation_emit(new.user_id, 'contact_created', new.id, '{}'::jsonb);
  end if;
  for v_tag in
    select distinct t from unnest(coalesce(new.tags, '{}'::text[])) t
     where tg_op = 'INSERT' or not (t = any (coalesce(old.tags, '{}'::text[])))
  loop
    perform public._automation_emit(new.user_id, 'contact_tag_added', new.id, jsonb_build_object('tag', v_tag));
  end loop;
  return null;
exception when others then
  raise warning 'automation contact: %', sqlerrm;
  return null;
end $$;

drop trigger if exists automation_on_contact on public.crm_contacts;
create trigger automation_on_contact after insert or update of tags on public.crm_contacts
  for each row execute function public._automation_on_contact();

-- Ventas: registrada.
create or replace function public._automation_on_sale()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  perform public._automation_emit(new.user_id, 'sale_created', new.contact_id, jsonb_build_object('sale_id', new.id));
  return null;
exception when others then
  raise warning 'automation sale: %', sqlerrm;
  return null;
end $$;

drop trigger if exists automation_on_sale on public.crm_sales;
create trigger automation_on_sale after insert on public.crm_sales
  for each row execute function public._automation_on_sale();

-- ─── Funciones del motor (solo service role) ─────────────────────────────────────────────────────

create or replace function public.automation_claim_events(p_limit integer)
returns setof public.crm_automation_events language sql security definer set search_path = public as $$
  update public.crm_automation_events e
     set locked_until = now() + interval '2 minutes', attempts = e.attempts + 1
   where e.id in (select id from public.crm_automation_events
                   where (locked_until is null or locked_until < now()) and attempts < 5
                   order by created_at limit p_limit for update skip locked)
  returning e.*;
$$;

create or replace function public.automation_claim_runs(p_limit integer)
returns setof public.crm_automation_runs language sql security definer set search_path = public as $$
  update public.crm_automation_runs r
     set locked_until = now() + interval '3 minutes'
   where r.id in (select id from public.crm_automation_runs
                   where wake_at <= now() and (locked_until is null or locked_until < now())
                   order by wake_at limit p_limit for update skip locked)
  returning r.*;
$$;

-- Arranca una ejecución con la versión actual de los pasos (si la automatización sigue activa).
create or replace function public.automation_start_run(p_automation uuid, p_contact uuid, p_payload jsonb)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_id uuid;
begin
  insert into public.crm_automation_runs (automation_id, user_id, contact_id, payload, steps)
  select a.id, a.user_id, p_contact, coalesce(p_payload, '{}'::jsonb), a.steps
    from public.crm_automations a where a.id = p_automation and a.status = 'active'
  returning id into v_id;
  if v_id is not null then
    update public.crm_automations set runs_count = runs_count + 1, last_run_at = now() where id = p_automation;
  end if;
  return v_id;
end $$;

-- Disparo por tiempo: solo la primera vez por clave.
create or replace function public.automation_fire_once(p_automation uuid, p_key text, p_contact uuid, p_payload jsonb)
returns uuid language plpgsql security definer set search_path = public as $$
begin
  insert into public.crm_automation_fired (automation_id, ref_key) values (p_automation, p_key) on conflict do nothing;
  if not found then return null; end if;
  return public.automation_start_run(p_automation, p_contact, p_payload);
end $$;

create or replace function public.automation_record_error(p_automation uuid, p_error text)
returns void language sql security definer set search_path = public as $$
  update public.crm_automations
     set errors_count = errors_count + 1, last_error = left(p_error, 500), last_error_at = now()
   where id = p_automation;
$$;

-- Citas cuyo «antes/después» (desfase en minutos, negativo = antes) cayó entre p_since y ahora.
create or replace function public.automation_due_appointments(p_user uuid, p_calendar uuid, p_offset_minutes integer, p_since timestamptz)
returns table (appointment_id uuid, contact_id uuid, calendar_id uuid, starts_at timestamptz)
language sql stable security definer set search_path = public as $$
  select x.id, x.contact_id, x.calendar_id, x.starts_at
    from (
      select a.id, a.contact_id, a.calendar_id,
             (a.date + make_time(a.hour, coalesce(a.minute, 0), 0))
               at time zone coalesce(nullif(c.timezone, ''), 'America/La_Paz') as starts_at
        from public.crm_appointments a
        left join public.crm_calendar_config c on c.id = a.calendar_id
       where a.user_id = p_user and a.status = 'confirmed'
         and (p_calendar is null or a.calendar_id = p_calendar)
         and a.date between current_date - 70 and current_date + 70
    ) x
   where x.starts_at + make_interval(mins => p_offset_minutes) <= now()
     and x.starts_at + make_interval(mins => p_offset_minutes) > greatest(p_since, now() - interval '30 minutes');
$$;

do $$
declare f text;
begin
  foreach f in array array[
    'public.automation_claim_events(integer)', 'public.automation_claim_runs(integer)',
    'public.automation_start_run(uuid, uuid, jsonb)', 'public.automation_fire_once(uuid, text, uuid, jsonb)',
    'public.automation_record_error(uuid, text)', 'public.automation_due_appointments(uuid, uuid, integer, timestamptz)']
  loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
    execute format('grant execute on function %s to service_role', f);
  end loop;
end $$;

-- ─── Para el CRM (solo el superadmin) ────────────────────────────────────────────────────────────

-- Todas sus automatizaciones (cuenta principal + subcuentas), para el listado con filtro por cuenta.
create or replace function public.admin_automations_overview()
returns table (id uuid, user_id uuid, account_name text, is_own boolean, name text, status text,
               trigger_type text, runs_count integer, last_run_at timestamptz, errors_count integer,
               last_error text, last_error_at timestamptz, updated_at timestamptz)
language sql stable security definer set search_path = public as $$
  select a.id, a.user_id,
         coalesce(nullif(trim(p.business_name), ''), u.email::text),
         a.user_id = auth.uid(), a.name, a.status, a.trigger_type, a.runs_count, a.last_run_at,
         a.errors_count, a.last_error, a.last_error_at, a.updated_at
    from public.crm_automations a
    join auth.users u on u.id = a.user_id
    left join public.crm_business_profile p on p.user_id = a.user_id
   where public.is_acrosoft_admin() and (a.user_id = auth.uid() or public.is_my_subaccount(a.user_id))
   order by a.updated_at desc;
$$;

-- Plantillas aprobadas del WhatsApp del superadmin (las subcuentas envían por ese número).
create or replace function public.admin_wa_templates()
returns table (id uuid, name text, language text, body_text text, variable_labels jsonb)
language sql stable security definer set search_path = public as $$
  select t.id, t.name, t.language, t.body_text, t.variable_labels
    from public.crm_wa_templates t
   where public.is_acrosoft_admin() and t.user_id = public.get_admin_user_id() and t.meta_status = 'APPROVED'
   order by t.name;
$$;

revoke all on function public.admin_automations_overview() from public, anon;
revoke all on function public.admin_wa_templates() from public, anon;
grant execute on function public.admin_automations_overview() to authenticated;
grant execute on function public.admin_wa_templates() to authenticated;

-- ─── Cron ────────────────────────────────────────────────────────────────────────────────────────

-- Reutiliza el service key de otro cron (no se escribe en este archivo).
do $$
declare v_key text;
begin
  select substring(command from 'Bearer (sb_secret_[A-Za-z0-9_\-]+)') into v_key
    from cron.job where jobname = 'send-push-reminders';
  if v_key is null then raise exception 'No se encontró el service key en cron.job'; end if;

  perform cron.unschedule(jobid) from cron.job where jobname in ('run-automations', 'cleanup-automation-fired');

  perform cron.schedule('run-automations', '* * * * *', format($cmd$
    select net.http_post(
      url     := 'https://rhlnjtrbydwzzuvqayfo.supabase.co/functions/v1/run-automations',
      headers := jsonb_build_object('Content-Type', 'application/json', 'Authorization', 'Bearer %s'),
      body    := '{}'::jsonb
    )
     where exists (select 1 from public.crm_automation_events)
        or exists (select 1 from public.crm_automation_runs where wake_at <= now())
        or exists (select 1 from public.crm_automations
                    where status = 'active' and trigger_type in ('appointment_before', 'appointment_after', 'schedule_weekly'))
  $cmd$, v_key));

  perform cron.schedule('cleanup-automation-fired', '25 3 * * 0',
    $cmd$ delete from public.crm_automation_fired where fired_at < now() - interval '90 days' $cmd$);
end $$;
