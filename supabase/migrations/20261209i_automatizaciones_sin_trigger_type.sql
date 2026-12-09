-- Quita las columnas de disparador único (reemplazadas por triggers en 20261209h).
-- Se aplica DESPUÉS de desplegar el run-automations que lee triggers.
-- Revisado: ninguna función ni trigger de la base lee trigger_type / trigger_config de crm_automations
-- (crm_wa_flows tiene su propio trigger_type, que no se toca).

drop index if exists public.crm_automations_lookup;
alter table public.crm_automations drop column if exists trigger_type;
alter table public.crm_automations drop column if exists trigger_config;
create index if not exists crm_automations_lookup on public.crm_automations (user_id, status);
