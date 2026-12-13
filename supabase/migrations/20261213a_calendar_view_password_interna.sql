-- Link público del calendario activado desde el servidor (activate-saas-client, al habilitar un SaaS).
-- set_calendar_view_password exige un usuario con sesión (auth.uid()), así que la parte que guarda la contraseña
-- pasa a una función interna que solo puede llamar service_role. La RPC de siempre la usa después de su chequeo.

create or replace function public.admin_set_calendar_view_password(p_calendar_id uuid, p_password text)
returns text
language plpgsql
security definer
set search_path to 'public', 'extensions'
as $$
declare v_token text; v_key text;
begin
  if p_password is null or length(p_password) < 6 or octet_length(p_password) > 72 then
    raise exception 'La contraseña debe tener entre 6 y 72 caracteres' using errcode = '22023';
  end if;
  select decrypted_secret into strict v_key from vault.decrypted_secrets where name = 'calendar_view_password_key';
  update public.crm_calendar_config
     set public_view_token = coalesce(public_view_token, replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''))
   where id = p_calendar_id returning public_view_token into v_token;
  if v_token is null then
    raise exception 'Calendario no encontrado' using errcode = 'P0002';
  end if;
  insert into public.crm_calendar_view_access (calendar_id, password_hash, password_encrypted, updated_at)
  values (p_calendar_id, crypt(p_password, gen_salt('bf', 10)), pgp_sym_encrypt(p_password, v_key), now())
  on conflict (calendar_id) do update
    set password_hash = excluded.password_hash, password_encrypted = excluded.password_encrypted, updated_at = now();
  delete from public.crm_calendar_view_sessions where calendar_id = p_calendar_id;
  return v_token;
end; $$;

revoke all on function public.admin_set_calendar_view_password(uuid, text) from public, anon, authenticated;
grant execute on function public.admin_set_calendar_view_password(uuid, text) to service_role;

create or replace function public.set_calendar_view_password(p_calendar_id uuid, p_password text)
returns text
language plpgsql
security definer
set search_path to 'public', 'extensions'
as $$
begin
  if not public.can_edit_calendar_view(p_calendar_id) then
    raise exception 'No tienes permiso para cambiar este calendario' using errcode = '42501';
  end if;
  return public.admin_set_calendar_view_password(p_calendar_id, p_password);
end; $$;
