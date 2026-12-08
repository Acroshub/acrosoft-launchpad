-- Se retiró «Renovaciones»: fuera la tarea diaria que enviaba los avisos por correo.
-- Las columnas de renovación de crm_sales se conservan (historial).
select cron.unschedule(jobid) from cron.job where jobname = 'send-renewal-reminders-daily';
