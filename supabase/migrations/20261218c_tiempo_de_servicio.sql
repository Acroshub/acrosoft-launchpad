-- Tiempo de servicio de un cliente SaaS: desde cuándo se le da el servicio y hasta cuándo. NO es lo mismo que el acceso SaaS
-- (starts_at / expires_at, que son de la cuenta del cliente y ya no se piden al habilitar): esto lo define el superadmin en la ficha
-- y alimenta la tarjeta «Tiempo de servicio» del Inicio.
alter table public.crm_saas_access
  add column if not exists service_starts_at date,
  add column if not exists service_ends_at   date,
  add constraint crm_saas_access_service_range_chk
    check (service_starts_at is null or service_ends_at is null or service_ends_at >= service_starts_at);
