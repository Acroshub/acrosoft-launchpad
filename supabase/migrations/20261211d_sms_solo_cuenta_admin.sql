-- SMS de citas por el número toll-free de Twilio (Acros Software LLC). Twilio lo aprobó solo para
-- citas con Acros Software, así que únicamente los calendarios del superadmin pueden pedir el
-- consentimiento de SMS (sms_reminders_enabled). Otra cuenta no puede activarlo ni por la API.

create or replace function public.crm_calendar_sms_solo_admin()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.sms_reminders_enabled is true and new.user_id is distinct from public.get_admin_user_id() then
    raise exception 'Los SMS de citas son solo de la cuenta principal';
  end if;
  return new;
end;
$$;
revoke all on function public.crm_calendar_sms_solo_admin() from public, anon, authenticated;

drop trigger if exists trg_calendar_sms_solo_admin on public.crm_calendar_config;
create trigger trg_calendar_sms_solo_admin
  before insert or update of sms_reminders_enabled, user_id on public.crm_calendar_config
  for each row execute function public.crm_calendar_sms_solo_admin();
