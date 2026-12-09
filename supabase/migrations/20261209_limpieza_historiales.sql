-- Limpieza de historiales y fin de las Notificaciones Push manuales.
--
-- Todo lo que se borra queda antes copiado en el esquema backup_20261208 (el mismo del
-- respaldo anterior), para poder recuperarlo si hiciera falta.
--
-- Se borra:
--   · Historial de Comunicaciones: los recordatorios ya enviados o fallidos (y su cola).
--     Los pendientes de enviar se conservan.
--   · Logs (crm_logs)
--   · Costos IA (crm_ai_usage_log)
--   · Notificaciones Críticas (crm_admin_alerts)
--   · Notificaciones Push manuales: tabla de historial y las dos funciones del panel.
--     Las suscripciones (crm_push_subscriptions) NO se tocan: las usan las alertas
--     críticas y los avisos de reservas.

-- ─── Respaldo ────────────────────────────────────────────────────────────────

create table backup_20261208.crm_reminders as
  select * from public.crm_reminders where status::text in ('sent', 'failed', 'skipped');

create table backup_20261208.crm_reminder_queue as
  select q.* from public.crm_reminder_queue q
   where q.reminder_id in (select id from backup_20261208.crm_reminders);

create table backup_20261208.crm_logs as table public.crm_logs;
create table backup_20261208.crm_ai_usage_log as table public.crm_ai_usage_log;
create table backup_20261208.crm_admin_alerts as table public.crm_admin_alerts;
create table backup_20261208.crm_push_notification_log as table public.crm_push_notification_log;

-- ─── Borrado ─────────────────────────────────────────────────────────────────

-- La cola se borra sola (clave foránea con cascade)
delete from public.crm_reminders where status::text in ('sent', 'failed', 'skipped');

delete from public.crm_logs;
delete from public.crm_ai_usage_log;
delete from public.crm_admin_alerts;

drop function if exists public.admin_push_subscriptions_count();
drop function if exists public.admin_push_tenant_subscription_counts();
drop table if exists public.crm_push_notification_log;
