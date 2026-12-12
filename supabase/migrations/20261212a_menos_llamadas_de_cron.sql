-- Menos llamadas de pg_cron a Edge Functions, para bajar la cuota de Log Ingestion del plan gratis.
--
-- Cada llamada deja varias líneas de log aunque no haya trabajo: la petición a la función, el arranque del
-- runtime y una línea de la API por cada consulta que hace la función. Hasta hoy eran ~2.000 llamadas al día.
--
--   · run-automations: llamaba CADA MINUTO porque la condición «hay automatizaciones por horario o por cita»
--     siempre se cumple mientras exista una activa. Ahora:
--       - eventos pendientes y ejecuciones que despertaron → sigue siendo al minuto (sin retraso)
--       - disparos por tiempo (horario, antes/después de cita, sin respuesta) → cada 5 minutos.
--         No se pierde ninguno: scheduleSlotDue, automation_due_appointments y automation_due_no_reply aceptan
--         hasta 30 minutos de atraso, y automation_fire_once evita duplicados. Como mucho salen 5 min más tarde.
--     Se suma wa_no_reply a la condición: la función ya lo trataba como disparo por tiempo, pero el cron no lo
--     miraba, así que una automatización que solo tuviera ese disparador no se habría evaluado nunca.
--
--   · sync-google-calendar: de cada 5 a cada 15 minutos. Los cambios de Google llegan al instante por el canal
--     de aviso (watch); el barrido del cron es el respaldo y la renovación del canal (vence a los 7 días).
--     Se renombra el job, que llevaba «every-5min» en el nombre.
--
--   · wa-health-check se queda cada 5 minutos a propósito: sus comprobaciones miran ventanas de 10 minutos, y
--     espaciarlo dejaría huecos sin vigilar.
--
-- Los otros dos crons de cada minuto (send-wa-instant-scheduler, send-push-reminders) y wa-inbox-retry ya
-- solo llaman cuando hay algo pendiente.

do $$
declare
  v_key text;
  v_sync_cmd text;
begin
  select substring(command from 'Bearer (sb_secret_[A-Za-z0-9_\-]+)') into v_key
    from cron.job where jobname = 'send-push-reminders';
  if v_key is null then raise exception 'No se encontró el service key en cron.job'; end if;

  -- run-automations
  perform cron.unschedule(jobid) from cron.job where jobname = 'run-automations';

  perform cron.schedule('run-automations', '* * * * *', format($cmd$
    select net.http_post(
      url     := 'https://rhlnjtrbydwzzuvqayfo.supabase.co/functions/v1/run-automations',
      headers := jsonb_build_object('Content-Type', 'application/json', 'Authorization', 'Bearer %s'),
      body    := '{}'::jsonb
    )
     where exists (select 1 from public.crm_automation_events)
        or exists (select 1 from public.crm_automation_runs where wake_at <= now())
        or (extract(minute from now())::int %% 5 = 0
            and exists (select 1 from public.crm_automations
                         where status = 'active'
                           and (triggers @> '[{"type":"appointment_before"}]' or triggers @> '[{"type":"appointment_after"}]'
                                or triggers @> '[{"type":"schedule"}]' or triggers @> '[{"type":"wa_no_reply"}]')))
  $cmd$, v_key));

  -- sync-google-calendar: mismo comando, otra frecuencia y otro nombre.
  select command into v_sync_cmd from cron.job where jobname = 'sync-google-calendar-every-5min';
  if v_sync_cmd is not null then
    perform cron.unschedule('sync-google-calendar-every-5min');
    perform cron.schedule('sync-google-calendar', '*/15 * * * *', v_sync_cmd);
  end if;
end $$;
