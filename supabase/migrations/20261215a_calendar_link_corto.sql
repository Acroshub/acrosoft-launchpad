-- Link corto del calendario público: /c/<código de 8 caracteres> en vez de /calendario/<64 hex>.
-- El link largo de siempre sigue funcionando (hay clientes SaaS que ya lo tienen). Los dos abren el mismo calendario
-- y piden la misma contraseña, que sigue siendo obligatoria; el código corto nunca sustituye a la contraseña.
--
-- El código lo genera un trigger: nace con el link (token), se renueva cuando el token se renueva y se borra cuando el
-- link se apaga. Así lo cubren todos los caminos que ponen el token (el CRM, «Habilitar SaaS», etc.) sin tocarlos.

alter table public.crm_calendar_config
  add column if not exists public_view_code text;

alter table public.crm_calendar_config
  drop constraint if exists crm_calendar_config_public_view_code_fmt;
-- Alfabeto sin i, l, o, 0 ni 1 (se confunden al dictarlos o leerlos): 31 símbolos, 8 posiciones.
alter table public.crm_calendar_config
  add constraint crm_calendar_config_public_view_code_fmt
  check (public_view_code is null or public_view_code ~ '^[a-hj-km-np-z2-9]{8}$');

create unique index if not exists crm_calendar_config_public_view_code_key
  on public.crm_calendar_config (public_view_code)
  where public_view_code is not null;

create or replace function public.new_calendar_view_code()
returns text
language plpgsql
volatile
set search_path to 'public'
as $$
declare
  alphabet constant text := 'abcdefghjkmnpqrstuvwxyz23456789';
  bytes bytea;
  code  text;
  i     int;
  tries int := 0;
begin
  loop
    -- gen_random_uuid() sale del generador criptográfico: 16 bytes al azar, se usan 8.
    bytes := decode(replace(gen_random_uuid()::text, '-', ''), 'hex');
    code := '';
    for i in 0..7 loop
      code := code || substr(alphabet, (get_byte(bytes, i) % 31) + 1, 1);
    end loop;
    exit when not exists (select 1 from public.crm_calendar_config where public_view_code = code);
    tries := tries + 1;
    if tries > 20 then raise exception 'No se pudo generar un código de link único'; end if;
  end loop;
  return code;
end;
$$;
revoke all on function public.new_calendar_view_code() from public, anon, authenticated;
grant execute on function public.new_calendar_view_code() to service_role;

create or replace function public.crm_calendar_view_code_sync()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $$
begin
  if new.public_view_token is null then
    new.public_view_code := null;
  elsif new.public_view_code is null
     or (tg_op = 'UPDATE' and old.public_view_token is distinct from new.public_view_token) then
    new.public_view_code := public.new_calendar_view_code();
  end if;
  return new;
end;
$$;
revoke all on function public.crm_calendar_view_code_sync() from public, anon, authenticated;

drop trigger if exists crm_calendar_view_code_sync on public.crm_calendar_config;
create trigger crm_calendar_view_code_sync
  before insert or update of public_view_token on public.crm_calendar_config
  for each row execute function public.crm_calendar_view_code_sync();

-- Calendarios que ya tienen link: se les asigna su código (poner el token igual al que tiene dispara el trigger sin
-- cambiarlo, así que sus sesiones y su link largo no se tocan).
update public.crm_calendar_config
   set public_view_token = public_view_token
 where public_view_token is not null and public_view_code is null;

-- Contraseña del calendario para las automatizaciones (resumen de las 6 am por WhatsApp). La RPC de siempre exige un
-- usuario con sesión; esta solo la puede llamar service_role.
create or replace function public.admin_get_calendar_view_password(p_calendar_id uuid)
returns text
language plpgsql
stable
security definer
set search_path = public, extensions
as $$
declare
  v_encrypted bytea;
  v_key       text;
begin
  select password_encrypted into v_encrypted from public.crm_calendar_view_access where calendar_id = p_calendar_id;
  if v_encrypted is null then return null; end if;
  select decrypted_secret into strict v_key from vault.decrypted_secrets where name = 'calendar_view_password_key';
  return pgp_sym_decrypt(v_encrypted, v_key);
end;
$$;
revoke all on function public.admin_get_calendar_view_password(uuid) from public, anon, authenticated;
grant execute on function public.admin_get_calendar_view_password(uuid) to service_role;
