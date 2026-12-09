-- Automatizaciones con varios disparadores (basta con que ocurra cualquiera), como en GoHighLevel.
-- triggers = [{ "id": "t1", "type": "form_submitted", "config": { … } }, …]
-- La repetición semanal deja de ser disparador (ahora es una espera «hasta un día de la semana / del mes»).
--
-- Las columnas viejas trigger_type / trigger_config se quitan en 20261209i, DESPUÉS de desplegar el motor nuevo
-- (el que está en producción todavía las lee).

alter table public.crm_automations add column if not exists triggers jsonb not null default '[]'::jsonb;

update public.crm_automations
   set triggers = jsonb_build_array(jsonb_build_object('id', 't1', 'type', trigger_type, 'config', coalesce(trigger_config, '{}'::jsonb)))
 where trigger_type is not null and trigger_type <> 'schedule_weekly' and triggers = '[]'::jsonb;

create index if not exists crm_automations_triggers on public.crm_automations using gin (triggers jsonb_path_ops);

-- Encola un evento solo si la cuenta tiene una automatización activa con un disparador de ese tipo.
create or replace function public._automation_emit(p_user uuid, p_type text, p_contact uuid, p_payload jsonb)
returns void language plpgsql security definer set search_path = public as $$
begin
  if p_user is null or p_type is null then return; end if;
  if not exists (select 1 from public.crm_automations
                  where user_id = p_user and status = 'active'
                    and triggers @> jsonb_build_array(jsonb_build_object('type', p_type))) then
    return;
  end if;
  insert into public.crm_automation_events (user_id, type, contact_id, payload)
  values (p_user, p_type, p_contact, coalesce(p_payload, '{}'::jsonb));
exception when others then
  raise warning 'automation emit (%): %', p_type, sqlerrm;
end $$;

revoke all on function public._automation_emit(uuid, text, uuid, jsonb) from public, anon, authenticated;
grant execute on function public._automation_emit(uuid, text, uuid, jsonb) to service_role;

-- Listado: devuelve la lista de disparadores en vez de uno solo.
drop function if exists public.admin_automations_overview();
create function public.admin_automations_overview()
returns table (id uuid, user_id uuid, account_name text, is_own boolean, name text, status text,
               triggers jsonb, runs_count integer, last_run_at timestamptz, errors_count integer,
               last_error text, last_error_at timestamptz, updated_at timestamptz)
language sql stable security definer set search_path = public as $$
  select a.id, a.user_id,
         coalesce(nullif(trim(p.business_name), ''), u.email::text),
         a.user_id = auth.uid(), a.name, a.status, a.triggers, a.runs_count, a.last_run_at,
         a.errors_count, a.last_error, a.last_error_at, a.updated_at
    from public.crm_automations a
    join auth.users u on u.id = a.user_id
    left join public.crm_business_profile p on p.user_id = a.user_id
   where public.is_acrosoft_admin() and (a.user_id = auth.uid() or public.is_my_subaccount(a.user_id))
   order by a.updated_at desc;
$$;

revoke all on function public.admin_automations_overview() from public, anon;
grant execute on function public.admin_automations_overview() to authenticated;

-- Cron: solo llama al motor si hay eventos, esperas vencidas o disparadores antes/después de la cita activos.
do $$
declare v_key text;
begin
  select substring(command from 'Bearer (sb_secret_[A-Za-z0-9_\-]+)') into v_key
    from cron.job where jobname = 'send-push-reminders';
  if v_key is null then raise exception 'No se encontró el service key en cron.job'; end if;

  perform cron.unschedule(jobid) from cron.job where jobname = 'run-automations';

  perform cron.schedule('run-automations', '* * * * *', format($cmd$
    select net.http_post(
      url     := 'https://rhlnjtrbydwzzuvqayfo.supabase.co/functions/v1/run-automations',
      headers := jsonb_build_object('Content-Type', 'application/json', 'Authorization', 'Bearer %s'),
      body    := '{}'::jsonb
    )
     where exists (select 1 from public.crm_automation_events)
        or exists (select 1 from public.crm_automation_runs where wake_at <= now())
        or exists (select 1 from public.crm_automations
                    where status = 'active'
                      and (triggers @> '[{"type":"appointment_before"}]' or triggers @> '[{"type":"appointment_after"}]'))
  $cmd$, v_key));
end $$;
