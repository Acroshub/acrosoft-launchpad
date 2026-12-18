-- Zona horaria del contacto elegida a mano en su ficha (null = la que se deduce de sus formularios o su teléfono).
alter table public.crm_contacts
  add column if not exists timezone text
  constraint crm_contacts_timezone_chk check (timezone is null or (length(timezone) <= 64 and timezone ~ '^[A-Za-z_]+(/[A-Za-z0-9_+-]+)*$'));

-- Zona en la que se escribió la hora del recordatorio: null = la del superadmin; con valor = la del contacto en ese momento.
-- Solo sirve para mostrarlo y reabrirlo igual al editar: remind_at sigue siendo el instante exacto (UTC) que usa el cron.
alter table public.crm_push_reminders
  add column if not exists timezone text
  constraint crm_push_reminders_timezone_chk check (timezone is null or (length(timezone) <= 64 and timezone ~ '^[A-Za-z_]+(/[A-Za-z0-9_+-]+)*$'));
