-- Se deja de guardar en la base de datos:
--   · Logs (crm_logs): los escribían 16 triggers de otras tablas y las Edge Functions.
--   · Costos IA (crm_ai_usage_log) y sus dos funciones de consulta.
--   · Historial de Notificaciones Críticas: crm_admin_alerts se queda SOLO con lo activo ahora
--     (wa-health-check la usa para no repetir el aviso cada 5 minutos); lo resuelto se borra.
--
-- Antes de borrar, todo queda copiado en el esquema backup_20261208.
-- Los triggers y sus funciones se quitan ANTES de borrar crm_logs: si no, seguirían apuntando a una tabla que ya no existe.

-- ─── Respaldo ────────────────────────────────────────────────────────────────

create table backup_20261208.crm_logs_20261209 as table public.crm_logs;
create table backup_20261208.crm_ai_usage_log_20261209 as table public.crm_ai_usage_log;
create table backup_20261208.crm_admin_alerts_20261209 as table public.crm_admin_alerts;

-- ─── Logs ────────────────────────────────────────────────────────────────────

do $$
declare r record;
begin
  for r in
    select c.relname, t.tgname
      from pg_trigger t
      join pg_class c on c.oid = t.tgrelid
      join pg_proc p on p.oid = t.tgfoid
     where not t.tgisinternal and p.proname in ('_log_crm_change', '_log_crm_video_change')
  loop
    execute format('drop trigger %I on public.%I', r.tgname, r.relname);
  end loop;
end $$;

drop function if exists public._log_crm_change();
drop function if exists public._log_crm_video_change();
drop table if exists public.crm_logs;

-- ─── Costos IA ───────────────────────────────────────────────────────────────

do $$
declare r record;
begin
  for r in
    select p.oid::regprocedure as firma
      from pg_proc p
      join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public' and p.proname in ('get_ai_usage_by_account', 'get_ai_usage_by_source')
  loop
    execute format('drop function %s', r.firma);
  end loop;
end $$;

drop table if exists public.crm_ai_usage_log;

-- ─── Notificaciones Críticas: sin historial ──────────────────────────────────

delete from public.crm_admin_alerts where resolved_at is not null;
