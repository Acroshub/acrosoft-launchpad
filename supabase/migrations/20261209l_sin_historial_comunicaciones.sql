-- Se quitó «Historial de Comunicaciones» de Ajustes: mostraba crm_reminders, del sistema viejo
-- de avisos por calendario/formulario (sin reglas configuradas, tabla vacía). Los envíos ahora
-- los hace el motor de Automatizaciones. La tarea que encolaba esos avisos cada 5 min no hacía
-- nada: se apaga. Las tablas y la Edge Function se conservan.
select cron.unschedule('queue-reminders-every-5min')
where exists (select 1 from cron.job where jobname = 'queue-reminders-every-5min');
