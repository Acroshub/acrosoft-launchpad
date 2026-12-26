-- El asistente de dueños puede reprogramar sin avisar al cliente. El SMS de «cita reprogramada» lo dispara el trigger,
-- así que la marca tiene que viajar en la misma transacción que el update.
create or replace function public._automation_on_appointment()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_payload jsonb;
begin
  v_payload := jsonb_build_object('appointment_id', new.id, 'calendar_id', new.calendar_id);
  if tg_op = 'INSERT' then
    if new.status = 'confirmed' then
      perform public._automation_emit(new.user_id, 'appointment_booked', new.contact_id, v_payload);
    end if;
  elsif new.status = 'cancelled' and old.status is distinct from 'cancelled' then
    perform public._automation_emit(new.user_id, 'appointment_cancelled', new.contact_id, v_payload);
  elsif new.status = 'confirmed'
    and (new.date, new.hour, coalesce(new.minute, 0)) is distinct from (old.date, old.hour, coalesce(old.minute, 0))
    and coalesce(current_setting('app.skip_client_notice', true), '') <> '1' then
    perform public._automation_emit(new.user_id, 'appointment_rescheduled', new.contact_id, v_payload);
  end if;
  return null;
exception when others then
  raise warning 'automation appointment: %', sqlerrm;
  return null;
end $$;

create or replace function public.owner_reschedule_appointment(
  p_user uuid, p_id uuid, p_date date, p_hour int, p_minute int, p_notify boolean
) returns void language plpgsql set search_path = public as $$
begin
  perform set_config('app.skip_client_notice', case when p_notify then '' else '1' end, true);
  update public.crm_appointments set date = p_date, hour = p_hour, minute = p_minute
   where id = p_id and user_id = p_user;
  perform set_config('app.skip_client_notice', '', true);
end $$;

revoke all on function public.owner_reschedule_appointment(uuid, uuid, date, int, int, boolean) from public, anon, authenticated;
grant execute on function public.owner_reschedule_appointment(uuid, uuid, date, int, int, boolean) to service_role;
