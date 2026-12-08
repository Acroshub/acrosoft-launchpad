-- Cuenta principal y subcuentas.
--
-- La app manda en cada consulta la cuenta elegida (cabecera x-account-id). Esa
-- cabecera nunca concede acceso a un staff: solo RESTRINGE las filas a la cuenta
-- elegida. Los permisos siguen saliendo de la ficha en crm_staff (una por cuenta).
-- La única excepción es el superadmin, que dentro de una subcuenta suya tiene el
-- acceso del dueño.

-- ─── Funciones ───────────────────────────────────────────────────────────────

create or replace function public.current_account_id()
returns uuid language plpgsql stable set search_path = public as $$
begin
  return nullif(nullif(current_setting('request.headers', true), '')::json ->> 'x-account-id', '')::uuid;
exception when others then
  return null;
end $$;

create or replace function public.is_my_subaccount(p_account uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select public.is_acrosoft_admin() and exists (
    select 1 from public.crm_client_accounts c
     where c.client_user_id = p_account
       and c.admin_user_id = auth.uid()
       and c.client_user_id <> auth.uid()
       and c.deleted_at is null
  );
$$;

-- La subcuenta en la que el superadmin está trabajando ahora, o null.
create or replace function public.agency_account_id()
returns uuid language sql stable security definer set search_path = public as $$
  select case when public.is_my_subaccount(public.current_account_id())
              then public.current_account_id() end;
$$;

-- Cuentas a las que puede entrar quien inició sesión.
create or replace function public.my_accounts()
returns table (account_id uuid, name text, role text, is_main boolean,
               is_subaccount boolean, suspended boolean, staff jsonb)
language sql stable security definer set search_path = public as $$
  with me as (select auth.uid() as uid),
  candidates as (
    -- La propia (un staff puro no tiene cuenta propia)
    select me.uid as id, 'owner'::text as role, null::jsonb as staff, 1 as priority
      from me
     where me.uid is not null and (
           public.is_acrosoft_admin()
        or exists (select 1 from public.crm_client_accounts c where c.client_user_id = me.uid)
        or not exists (select 1 from public.crm_staff s where s.staff_user_id = me.uid and s.status = 'active'))
    union all
    select c.client_user_id, 'agency_admin', null::jsonb, 2
      from public.crm_client_accounts c, me
     where public.is_acrosoft_admin() and c.admin_user_id = me.uid
       and c.client_user_id is not null and c.client_user_id <> me.uid and c.deleted_at is null
    union all
    select s.owner_user_id, 'staff', to_jsonb(s), 3
      from public.crm_staff s, me
     where s.staff_user_id = me.uid and s.status = 'active' and s.owner_user_id <> me.uid
  ),
  best as (
    select distinct on (id) id, role, staff from candidates order by id, priority
  ),
  described as (
    select b.id, b.role, b.staff,
           coalesce(nullif(trim(p.business_name), ''), u.email::text) as name,
           lower(u.email) = 'e.daniel.acero.r@gmail.com' as is_main,
           exists (select 1 from public.crm_client_accounts c where c.client_user_id = b.id) as is_subaccount,
           exists (select 1 from public.crm_client_accounts c where c.client_user_id = b.id and c.status = 'disabled') as suspended
      from best b
      join auth.users u on u.id = b.id
      left join public.crm_business_profile p on p.user_id = b.id
  )
  select d.id, d.name, d.role, d.is_main, d.is_subaccount, d.suspended, d.staff
    from described d
   where not (d.role = 'staff' and d.suspended)
   order by (d.role = 'owner') desc, d.is_main desc, d.name;
$$;

revoke all on function public.my_accounts() from public, anon;
grant execute on function public.my_accounts() to authenticated;

-- ─── Separación de datos por cuenta elegida ──────────────────────────────────

do $$
declare t text;
begin
  for t in
    select c.table_name
      from information_schema.columns c
      join information_schema.tables x on x.table_schema = c.table_schema and x.table_name = c.table_name
     where c.table_schema = 'public' and c.column_name = 'user_id' and x.table_type = 'BASE TABLE'
       -- Se leen a propósito entre cuentas (paneles del superadmin) o son de la persona
       and c.table_name not in ('crm_admin_alerts', 'crm_ai_usage_log', 'crm_push_subscriptions', 'support_tickets')
  loop
    execute format('drop policy if exists "cuenta_activa" on public.%I', t);
    execute format(
      'create policy "cuenta_activa" on public.%I as restrictive for all to authenticated
         using ((select public.current_account_id()) is null or user_id = (select public.current_account_id()))
         with check ((select public.current_account_id()) is null or user_id = (select public.current_account_id()))', t);
  end loop;
end $$;

-- ─── El superadmin dentro de una subcuenta actúa como su dueño ───────────────

do $$
declare t text;
begin
  foreach t in array array[
    'crm_appointments', 'crm_blocked_slots', 'crm_business_profile', 'crm_calendar_config',
    'crm_contacts', 'crm_contact_notes', 'crm_email_templates', 'crm_forms', 'crm_google_events',
    'crm_logs', 'crm_onboarding_docs', 'crm_reminder_config', 'crm_reminders']
  loop
    execute format('drop policy if exists "agencia_en_subcuenta" on public.%I', t);
    execute format(
      'create policy "agencia_en_subcuenta" on public.%I for all to authenticated
         using (user_id = (select public.agency_account_id()))
         with check (user_id = (select public.agency_account_id()))', t);
  end loop;
end $$;

drop policy if exists "agencia_lee_envios" on public.crm_form_submissions;
create policy "agencia_lee_envios" on public.crm_form_submissions for select to authenticated
  using (exists (select 1 from public.crm_forms f
                  where f.id = crm_form_submissions.form_id and f.user_id = (select public.agency_account_id())));

drop policy if exists "agencia_encola_recordatorios" on public.crm_reminder_queue;
create policy "agencia_encola_recordatorios" on public.crm_reminder_queue for insert to authenticated
  with check (exists (select 1 from public.crm_reminders r
                       where r.id = crm_reminder_queue.reminder_id and r.user_id = (select public.agency_account_id())));

drop policy if exists "agencia_lee_adjuntos" on storage.objects;
create policy "agencia_lee_adjuntos" on storage.objects for select to authenticated
  using (bucket_id = 'form-uploads' and owner_id = (select public.agency_account_id())::text);

-- El permiso "editar Mi Negocio" existía en pantalla pero la base de datos no lo permitía.
drop policy if exists "Staff crea perfil del dueno" on public.crm_business_profile;
create policy "Staff crea perfil del dueno" on public.crm_business_profile for insert to authenticated
  with check (public.crm_staff_has_perm(user_id, 'perm_mi_negocio_datos', 'edit'));
drop policy if exists "Staff edita perfil del dueno" on public.crm_business_profile;
create policy "Staff edita perfil del dueno" on public.crm_business_profile for update to authenticated
  using (public.crm_staff_has_perm(user_id, 'perm_mi_negocio_datos', 'edit'))
  with check (public.crm_staff_has_perm(user_id, 'perm_mi_negocio_datos', 'edit'));

-- ─── Staff: quién agregó a quién ─────────────────────────────────────────────

alter table public.crm_staff
  add column if not exists added_by uuid references auth.users(id) on delete set null,
  add column if not exists added_by_name text,
  add column if not exists added_by_agency boolean not null default false;

-- La autoría la pone la base de datos: nadie puede falsearla desde la app.
create or replace function public.crm_staff_stamp_author()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    if auth.uid() is not null then
      new.added_by := auth.uid();
      new.added_by_agency := public.is_acrosoft_admin();
      select coalesce(
               nullif(trim(concat_ws(' ', p.first_name, p.last_name)), ''),
               nullif(trim(p.business_name), ''),
               u.email::text)
        into new.added_by_name
        from auth.users u
        left join public.crm_business_profile p on p.user_id = u.id
       where u.id = auth.uid();
    end if;
  elsif auth.uid() is not null and not public.is_acrosoft_admin() then
    new.added_by := old.added_by;
    new.added_by_name := old.added_by_name;
    new.added_by_agency := old.added_by_agency;
  end if;
  return new;
end $$;

drop trigger if exists crm_staff_stamp_author on public.crm_staff;
create trigger crm_staff_stamp_author before insert or update on public.crm_staff
  for each row execute function public.crm_staff_stamp_author();

-- El superadmin gestiona el staff de sus subcuentas.
drop policy if exists "agencia_gestiona_staff" on public.crm_staff;
create policy "agencia_gestiona_staff" on public.crm_staff for all to authenticated
  using (public.is_my_subaccount(owner_user_id))
  with check (public.is_my_subaccount(owner_user_id));

-- El cliente ve el staff que agregó el superadmin, pero no lo edita ni lo quita.
drop policy if exists "staff_de_agencia_no_editable" on public.crm_staff;
create policy "staff_de_agencia_no_editable" on public.crm_staff as restrictive for update to authenticated
  using (not added_by_agency or public.is_acrosoft_admin() or staff_user_id = auth.uid())
  with check (not added_by_agency or public.is_acrosoft_admin() or staff_user_id = auth.uid());
drop policy if exists "staff_de_agencia_no_eliminable" on public.crm_staff;
create policy "staff_de_agencia_no_eliminable" on public.crm_staff as restrictive for delete to authenticated
  using (not added_by_agency or public.is_acrosoft_admin());

-- El candado de permisos dejaba fuera a las Edge Functions (sin auth.uid()):
-- vincular a alguien que ya tenía cuenta fallaba en silencio.
create or replace function public.crm_staff_prevent_perm_escalation()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if current_setting('app.crm_staff_trusted_update', true) = 'true' or auth.uid() is null then
    return new;
  end if;

  if auth.uid() = new.owner_user_id and auth.uid() = old.owner_user_id then
    return new;
  end if;

  if new.owner_user_id = old.owner_user_id and public.is_my_subaccount(old.owner_user_id) then
    return new;
  end if;

  -- El propio staff solo puede cambiar sus datos de contacto
  if (to_jsonb(new) - 'name' - 'description' - 'phone')
     is distinct from (to_jsonb(old) - 'name' - 'description' - 'phone') then
    raise exception 'Staff members cannot modify ownership, identity, status or permissions on their own record';
  end if;

  return new;
end $$;

-- Una invitación activa todas las fichas que la misma persona recibió del mismo
-- invitador, y solo si el correo de la sesión es el invitado.
create or replace function public.activate_staff_invitation()
returns void language plpgsql security definer set search_path = public as $$
declare
  v_staff_id uuid;
  v_owner_id uuid;
  v_email    text;
  v_added_by uuid;
  v_rows     int;
begin
  begin
    v_staff_id := (auth.jwt() -> 'user_metadata' ->> 'staff_id')::uuid;
    v_owner_id := (auth.jwt() -> 'user_metadata' ->> 'owner_user_id')::uuid;
  exception when others then
    raise exception 'Missing or invalid staff metadata in token';
  end;

  if v_staff_id is null or v_owner_id is null then
    raise exception 'Missing staff_id or owner_user_id in token metadata';
  end if;

  select lower(email) into v_email from auth.users where id = auth.uid();
  perform set_config('app.crm_staff_trusted_update', 'true', true);

  update public.crm_staff
     set staff_user_id = auth.uid(), status = 'active'
   where id = v_staff_id and owner_user_id = v_owner_id and status = 'invited'
     and lower(email) = v_email
  returning added_by into v_added_by;

  get diagnostics v_rows = row_count;
  if v_rows = 0 then
    raise exception 'Staff record not found, wrong owner, or already activated';
  end if;

  if v_added_by is not null then
    update public.crm_staff
       set staff_user_id = auth.uid(), status = 'active'
     where status = 'invited' and staff_user_id is null
       and added_by = v_added_by and lower(email) = v_email;
  end if;
end $$;

-- ─── Suspensión: no bloquear a quien tiene otras cuentas ─────────────────────

create or replace function public.user_access_blocked(p_user_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select
    exists (select 1 from public.crm_client_accounts ca
             where ca.client_user_id = p_user_id and ca.status = 'disabled')
    or (
      -- Staff puro (sin cuenta propia): bloqueado solo si TODAS sus cuentas lo están
      not exists (select 1 from public.crm_client_accounts ca where ca.client_user_id = p_user_id)
      and not exists (select 1 from auth.users u
                       where u.id = p_user_id and lower(u.email) = 'e.daniel.acero.r@gmail.com')
      and exists (select 1 from public.crm_staff s
                   where s.staff_user_id = p_user_id and s.status <> 'inactive')
      and not exists (
        select 1 from public.crm_staff s
         where s.staff_user_id = p_user_id and s.status <> 'inactive'
           and not exists (select 1 from public.crm_client_accounts ca
                            where ca.client_user_id = s.owner_user_id and ca.status = 'disabled'))
    );
$$;

create or replace function public.is_tenant_suspended(p_user_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select public.user_access_blocked(p_user_id);
$$;

-- ─── Contraseña del calendario compartido, también desde la agencia ──────────

create or replace function public.can_edit_calendar_view(p_calendar_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select auth.uid() is not null and exists (
    select 1 from public.crm_calendar_config c
     where c.id = p_calendar_id
       and (c.user_id = auth.uid()
         or c.user_id = public.agency_account_id()
         or exists (
              select 1 from public.crm_staff s
               where s.owner_user_id = c.user_id and s.staff_user_id = auth.uid() and s.status = 'active'
                 and (s.perm_calendarios ->> 'edit')::boolean)));
$$;

-- ─── Calendarios y formularios de una cuenta, para el editor de permisos ─────

create or replace function public.staff_item_options(p_account uuid)
returns table (kind text, id uuid, name text)
language sql stable security definer set search_path = public as $$
  select 'calendarios'::text, c.id, coalesce(c.name, c.slug, c.id::text)::text
    from public.crm_calendar_config c
   where c.user_id = p_account and c.contact_id is null
     and (p_account = auth.uid() or public.is_my_subaccount(p_account))
  union all
  select 'formularios'::text, f.id, f.name::text
    from public.crm_forms f
   where f.user_id = p_account
     and (p_account = auth.uid() or public.is_my_subaccount(p_account));
$$;

revoke all on function public.staff_item_options(uuid) from public, anon;
grant execute on function public.staff_item_options(uuid) to authenticated;
