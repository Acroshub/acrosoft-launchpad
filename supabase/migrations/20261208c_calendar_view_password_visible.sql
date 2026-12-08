-- «Ver contraseña» del link público: además del hash (con el que se verifica) se guarda una copia cifrada que
-- quien puede editar el calendario puede volver a ver. La llave vive en Supabase Vault, no en la tabla.
-- Las contraseñas puestas antes de esta migración solo tienen hash: se ven después de guardarlas otra vez.

select vault.create_secret(
  encode(extensions.gen_random_bytes(32), 'hex'),
  'calendar_view_password_key',
  'Cifra la contraseña de los links públicos de calendario'
)
where not exists (select 1 from vault.secrets where name = 'calendar_view_password_key');

alter table public.crm_calendar_view_access
  add column if not exists password_encrypted bytea;

-- El dueño del calendario o su staff con permiso de editar calendarios (igual que el RLS de crm_calendar_config).
create or replace function public.can_edit_calendar_view(p_calendar_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select auth.uid() is not null and exists (
    select 1 from public.crm_calendar_config c
     where c.id = p_calendar_id
       and (c.user_id = auth.uid() or exists (
         select 1 from public.crm_staff s
          where s.owner_user_id = c.user_id
            and s.staff_user_id = auth.uid()
            and s.status = 'active'
            and (s.perm_calendarios ->> 'edit')::boolean
       ))
  );
$$;

create or replace function public.set_calendar_view_password(p_calendar_id uuid, p_password text)
returns text
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_token text;
  v_key   text;
begin
  if not public.can_edit_calendar_view(p_calendar_id) then
    raise exception 'No tienes permiso para cambiar este calendario' using errcode = '42501';
  end if;

  -- bcrypt solo mira los primeros 72 bytes.
  if p_password is null or length(p_password) < 6 or octet_length(p_password) > 72 then
    raise exception 'La contraseña debe tener entre 6 y 72 caracteres' using errcode = '22023';
  end if;

  select decrypted_secret into strict v_key from vault.decrypted_secrets where name = 'calendar_view_password_key';

  update public.crm_calendar_config
     set public_view_token = coalesce(public_view_token, replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''))
   where id = p_calendar_id
   returning public_view_token into v_token;

  insert into public.crm_calendar_view_access (calendar_id, password_hash, password_encrypted, updated_at)
  values (p_calendar_id, crypt(p_password, gen_salt('bf', 10)), pgp_sym_encrypt(p_password, v_key), now())
  on conflict (calendar_id) do update
    set password_hash = excluded.password_hash, password_encrypted = excluded.password_encrypted, updated_at = now();

  delete from public.crm_calendar_view_sessions where calendar_id = p_calendar_id;

  return v_token;
end;
$$;

-- NULL = no hay copia que mostrar (link apagado o contraseña anterior a esta migración).
create or replace function public.get_calendar_view_password(p_calendar_id uuid)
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
  if not public.can_edit_calendar_view(p_calendar_id) then
    raise exception 'No tienes permiso para ver esta contraseña' using errcode = '42501';
  end if;

  select password_encrypted into v_encrypted from public.crm_calendar_view_access where calendar_id = p_calendar_id;
  if v_encrypted is null then return null; end if;

  select decrypted_secret into strict v_key from vault.decrypted_secrets where name = 'calendar_view_password_key';
  return pgp_sym_decrypt(v_encrypted, v_key);
end;
$$;

revoke execute on function public.can_edit_calendar_view(uuid) from public, anon, authenticated;
revoke execute on function public.get_calendar_view_password(uuid) from public, anon;
grant  execute on function public.get_calendar_view_password(uuid) to authenticated, service_role;
