-- Las subcuentas también son de Acros Software (organizan sus contactos), así que sus calendarios pueden
-- pedir el consentimiento de SMS. Se quita el bloqueo de 20261211d.
drop trigger if exists trg_calendar_sms_solo_admin on public.crm_calendar_config;
drop function if exists public.crm_calendar_sms_solo_admin();
