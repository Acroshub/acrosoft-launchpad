-- Co-superadmins: entran con su propio usuario y la base de datos los trata como al superadmin en todo,
-- salvo Expandlogy. La lista solo se toca con la service key / SQL: desde la app nadie puede nombrar a nadie.

create table if not exists public.crm_co_admins (
  user_id    uuid primary key references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);
alter table public.crm_co_admins enable row level security;
revoke all on public.crm_co_admins from anon, authenticated;

-- PostgREST la ejecuta antes de CADA petición (ver pgrst.db_pre_request): un error aquí tumba la API.
create or replace function public.api_pre_request()
returns void language plpgsql security definer set search_path = public as $$
declare
  claims jsonb;
  uid uuid;
  v_id uuid;
  v_email text;
begin
  perform set_config('app.co_admin', '', true);
  claims := nullif(current_setting('request.jwt.claims', true), '')::jsonb;
  if claims ->> 'role' is distinct from 'authenticated' then return; end if;
  uid := (claims ->> 'sub')::uuid;
  if not exists (select 1 from public.crm_co_admins c where c.user_id = uid) then return; end if;
  select u.id, u.email into v_id, v_email from auth.users u where u.id = public.get_admin_user_id();
  if v_id is null then return; end if;
  perform set_config('app.co_admin', uid::text, true);
  perform set_config('request.jwt.claims', (claims || jsonb_build_object('sub', v_id, 'email', v_email))::text, true);
end $$;
grant execute on function public.api_pre_request() to anon, authenticated, service_role, authenticator;

/** Esta petición a la API la hace un co-admin (ya convertida a la del superadmin). */
create or replace function public.is_co_admin_request()
returns boolean language sql stable as $$
  select coalesce(current_setting('app.co_admin', true), '') <> '';
$$;

/** La app pregunta con esto a quién representa: null si no es co-admin. */
create or replace function public.co_admin_session()
returns jsonb language sql stable security definer set search_path = public as $$
  select case when public.is_co_admin_request()
    then (select jsonb_build_object('id', u.id, 'email', u.email) from auth.users u where u.id = auth.uid()) end;
$$;
revoke all on function public.co_admin_session() from public, anon;
grant execute on function public.co_admin_session() to authenticated;

-- Expandlogy: solo el superadmin de verdad
do $$
declare t text;
begin
  foreach t in array array['crm_work_sheets', 'crm_work_entries', 'crm_work_rates', 'crm_work_statements'] loop
    execute format('drop policy if exists "sin_co_admin" on public.%I', t);
    execute format('create policy "sin_co_admin" on public.%I as restrictive for all to authenticated
      using (not public.is_co_admin_request()) with check (not public.is_co_admin_request())', t);
  end loop;
end $$;

-- Un co-admin no puede abrirse Expandlogy dando (o manejando) un staff que lo tenga
create or replace function public.crm_staff_co_admin_guard()
returns trigger language plpgsql set search_path = public as $$
begin
  if public.is_co_admin_request() and (
       (tg_op <> 'DELETE' and coalesce((new.perm_expandlogy ->> 'read')::boolean, false))
    or (tg_op <> 'INSERT' and coalesce((old.perm_expandlogy ->> 'read')::boolean, false))) then
    raise exception 'Solo Daniel Acero puede gestionar el acceso a Expandlogy';
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end $$;
drop trigger if exists crm_staff_co_admin_guard on public.crm_staff;
create trigger crm_staff_co_admin_guard before insert or update or delete on public.crm_staff
  for each row execute function public.crm_staff_co_admin_guard();

-- Archivos y tiempo real no pasan por PostgREST: ahí llega con su propio usuario.
create or replace function public.co_admin_owner()
returns uuid language sql stable security definer set search_path = public as $$
  select case when exists (select 1 from public.crm_co_admins c where c.user_id = auth.uid())
              then public.get_admin_user_id() end;
$$;
revoke all on function public.co_admin_owner() from public, anon;
grant execute on function public.co_admin_owner() to authenticated;

drop policy if exists "co_admin_archivos" on storage.objects;
create policy "co_admin_archivos" on storage.objects for all to authenticated
  using ((select public.co_admin_owner()) is not null and (
       (storage.foldername(name))[1] = (select public.co_admin_owner())::text
    or (storage.foldername(name))[2] = (select public.co_admin_owner())::text
    or owner_id = (select public.co_admin_owner())::text
    or bucket_id in ('video-thumbnails', 'support-attachments')))
  with check ((select public.co_admin_owner()) is not null and (
       (storage.foldername(name))[1] = (select public.co_admin_owner())::text
    or (storage.foldername(name))[2] = (select public.co_admin_owner())::text
    or bucket_id in ('video-thumbnails', 'support-attachments')));

drop policy if exists "co_admin_tiempo_real" on public.crm_wa_conversations;
create policy "co_admin_tiempo_real" on public.crm_wa_conversations for select to authenticated
  using (user_id = (select public.co_admin_owner()));
drop policy if exists "co_admin_tiempo_real" on public.crm_wa_messages;
create policy "co_admin_tiempo_real" on public.crm_wa_messages for select to authenticated
  using ((select public.co_admin_owner()) is not null and exists (select 1 from public.crm_wa_conversations c
                  where c.id = crm_wa_messages.conversation_id and c.user_id = (select public.co_admin_owner())));
drop policy if exists "co_admin_tiempo_real" on public.crm_comm_messages;
create policy "co_admin_tiempo_real" on public.crm_comm_messages for select to authenticated
  using ((select public.co_admin_owner()) is not null);
