-- Link público de solo lectura por calendario y copia de las respuestas del formulario en cada cita.

-- Clave secreta del link. NULL = desactivado. No se usa el id/slug del calendario porque esos ya son públicos
-- (van en el iframe de reserva) y esta vista muestra datos de las personas que agendaron.
alter table public.crm_calendar_config
  add column if not exists public_view_token text;

alter table public.crm_calendar_config
  drop constraint if exists crm_calendar_config_public_view_token_len;
alter table public.crm_calendar_config
  add constraint crm_calendar_config_public_view_token_len
  check (public_view_token is null or length(public_view_token) >= 32);

create unique index if not exists crm_calendar_config_public_view_token_key
  on public.crm_calendar_config (public_view_token)
  where public_view_token is not null;

-- Lo que la persona llenó al agendar: [{ "label": "...", "value": "..." }]. Antes solo vivía en la ficha del
-- contacto, que se sobrescribe si la misma persona vuelve a reservar.
alter table public.crm_appointments
  add column if not exists form_answers jsonb;
