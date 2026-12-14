-- «Antes de la cita» con «evitar la madrugada»: el motor (run-automations) calcula la hora de envío de cada cita
-- (appointmentSendAt en automation-core) en lugar de usar un desfase fijo, así que necesita las citas confirmadas
-- que empiezan en una ventana y cuándo se reservaron.
create or replace function public.automation_upcoming_appointments(
  p_user uuid, p_calendar uuid, p_from timestamptz, p_to timestamptz
) returns table(appointment_id uuid, contact_id uuid, calendar_id uuid, starts_at timestamptz, created_at timestamptz)
language sql
stable security definer
set search_path to 'public'
as $$
  select x.id, x.contact_id, x.calendar_id, x.starts_at, x.created_at
    from (
      select a.id, a.contact_id, a.calendar_id, a.created_at,
             (a.date + make_time(a.hour, coalesce(a.minute, 0), 0))
               at time zone coalesce(nullif(c.timezone, ''), 'America/La_Paz') as starts_at
        from public.crm_appointments a
        left join public.crm_calendar_config c on c.id = a.calendar_id
       where a.user_id = p_user and a.status = 'confirmed'
         and (p_calendar is null or a.calendar_id = p_calendar)
         and a.date between (p_from at time zone 'UTC')::date - 2 and (p_to at time zone 'UTC')::date + 2
    ) x
   where x.starts_at >= p_from and x.starts_at <= p_to;
$$;

revoke all on function public.automation_upcoming_appointments(uuid, uuid, timestamptz, timestamptz) from public, anon, authenticated;
grant execute on function public.automation_upcoming_appointments(uuid, uuid, timestamptz, timestamptz) to service_role;
