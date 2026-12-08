-- Contraseña obligatoria para el link público de solo lectura de un calendario.
--
-- El hash NO vive en crm_calendar_config porque el CRM lee esa tabla entera desde el navegador. Estas dos tablas no
-- tienen políticas: solo las tocan las funciones de abajo y la Edge Function calendar-public-view (service role).

create table if not exists public.crm_calendar_view_access (
  calendar_id   uuid primary key references public.crm_calendar_config(id) on delete cascade,
  password_hash text not null,
  updated_at    timestamptz not null default now()
);

-- Dispositivos que ya ingresaron la contraseña (30 días). Se guarda el SHA-256 de la sesión, no la sesión.
create table if not exists public.crm_calendar_view_sessions (
  token_hash  text primary key,
  calendar_id uuid not null references public.crm_calendar_config(id) on delete cascade,
  expires_at  timestamptz not null,
  created_at  timestamptz not null default now()
);
create index if not exists crm_calendar_view_sessions_calendar_idx
  on public.crm_calendar_view_sessions (calendar_id);

alter table public.crm_calendar_view_access   enable row level security;
alter table public.crm_calendar_view_sessions enable row level security;
revoke all on public.crm_calendar_view_access   from anon, authenticated;
revoke all on public.crm_calendar_view_sessions from anon, authenticated;

-- Pone o cambia la contraseña (y activa el link si estaba apagado). Cierra las sesiones abiertas.
-- Permisos: el dueño del calendario o su staff con permiso de editar calendarios (igual que el RLS de la tabla).
create or replace function public.set_calendar_view_password(p_calendar_id uuid, p_password text)
returns text
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_owner uuid;
  v_token text;
begin
  select user_id into v_owner from public.crm_calendar_config where id = p_calendar_id for update;

  if v_owner is null or auth.uid() is null or not (
    v_owner = auth.uid() or exists (
      select 1 from public.crm_staff s
       where s.owner_user_id = v_owner
         and s.staff_user_id = auth.uid()
         and s.status = 'active'
         and (s.perm_calendarios ->> 'edit')::boolean
    )
  ) then
    raise exception 'No tienes permiso para cambiar este calendario' using errcode = '42501';
  end if;

  -- bcrypt solo mira los primeros 72 bytes.
  if p_password is null or length(p_password) < 6 or octet_length(p_password) > 72 then
    raise exception 'La contraseña debe tener entre 6 y 72 caracteres' using errcode = '22023';
  end if;

  update public.crm_calendar_config
     set public_view_token = coalesce(public_view_token, replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''))
   where id = p_calendar_id
   returning public_view_token into v_token;

  insert into public.crm_calendar_view_access (calendar_id, password_hash, updated_at)
  values (p_calendar_id, crypt(p_password, gen_salt('bf', 10)), now())
  on conflict (calendar_id) do update set password_hash = excluded.password_hash, updated_at = now();

  delete from public.crm_calendar_view_sessions where calendar_id = p_calendar_id;

  return v_token;
end;
$$;

create or replace function public.verify_calendar_view_password(p_calendar_id uuid, p_password text)
returns boolean
language sql
stable
security definer
set search_path = public, extensions
as $$
  select exists (
    select 1 from public.crm_calendar_view_access a
     where a.calendar_id = p_calendar_id and a.password_hash = crypt(p_password, a.password_hash)
  );
$$;

-- Cambiar el link cierra las sesiones; apagarlo borra además la contraseña.
create or replace function public.crm_calendar_view_token_changed()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  delete from public.crm_calendar_view_sessions where calendar_id = new.id;
  if new.public_view_token is null then
    delete from public.crm_calendar_view_access where calendar_id = new.id;
  end if;
  return new;
end;
$$;

drop trigger if exists crm_calendar_view_token_changed on public.crm_calendar_config;
create trigger crm_calendar_view_token_changed
  after update of public_view_token on public.crm_calendar_config
  for each row when (old.public_view_token is distinct from new.public_view_token)
  execute function public.crm_calendar_view_token_changed();

revoke execute on function public.set_calendar_view_password(uuid, text) from public, anon;
grant  execute on function public.set_calendar_view_password(uuid, text) to authenticated, service_role;
revoke execute on function public.verify_calendar_view_password(uuid, text) from public, anon, authenticated;
grant  execute on function public.verify_calendar_view_password(uuid, text) to service_role;
revoke execute on function public.crm_calendar_view_token_changed() from public, anon, authenticated;
