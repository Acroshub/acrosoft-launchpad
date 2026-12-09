-- Automatizaciones: borrador + Publicar, y disparador «Horario».
--
-- draft = { "triggers": [...], "steps": [...] } con los cambios sin publicar (null = no hay). El editor autoguarda
-- ahí; «Publicar» lo copia a triggers / steps (lo que ejecuta el motor) y lo vacía. El nombre se guarda directo.
--
-- El cron también llama al motor si hay disparadores «Horario» activos (el motor decide si toca el turno).

alter table public.crm_automations add column if not exists draft jsonb;

drop function if exists public.admin_automations_overview();
create function public.admin_automations_overview()
returns table (id uuid, user_id uuid, account_name text, is_own boolean, name text, status text,
               triggers jsonb, has_draft boolean, runs_count integer, last_run_at timestamptz, errors_count integer,
               last_error text, last_error_at timestamptz, updated_at timestamptz)
language sql stable security definer set search_path = public as $$
  select a.id, a.user_id,
         coalesce(nullif(trim(p.business_name), ''), u.email::text),
         a.user_id = auth.uid(), a.name, a.status, a.triggers, a.draft is not null, a.runs_count, a.last_run_at,
         a.errors_count, a.last_error, a.last_error_at, a.updated_at
    from public.crm_automations a
    join auth.users u on u.id = a.user_id
    left join public.crm_business_profile p on p.user_id = a.user_id
   where public.is_acrosoft_admin() and (a.user_id = auth.uid() or public.is_my_subaccount(a.user_id))
   order by a.updated_at desc;
$$;

revoke all on function public.admin_automations_overview() from public, anon;
grant execute on function public.admin_automations_overview() to authenticated;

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
                      and (triggers @> '[{"type":"appointment_before"}]' or triggers @> '[{"type":"appointment_after"}]'
                           or triggers @> '[{"type":"schedule"}]'))
  $cmd$, v_key));
end $$;
