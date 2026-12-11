-- Staff con «Seleccionar» en Calendarios / Formularios: el «Admin» de un ítem concreto ahora vale en la base de datos.
--
-- Antes la pantalla dejaba editar ese calendario o formulario (canAccessItem en src/lib/permissions.ts), pero las
-- políticas solo miraban el permiso de toda la sección (perm_calendarios.edit / perm_formularios.edit), que en modo
-- «Seleccionar» es false: los cambios no se guardaban.
--
-- Mismo criterio que la pantalla: «Admin» en un calendario = configurarlo y crear, editar y borrar sus citas y
-- bloqueos; «Admin» en un formulario = editarlo. Crear o borrar calendarios y formularios sigue siendo de sección.
-- Las políticas existentes no se tocan: estas son permisivas y solo SUMAN el caso por ítem.

create or replace function public.staff_can_edit_item(p_owner uuid, p_section text, p_item uuid)
returns boolean
language sql stable security definer
set search_path = public
as $$
  select p_item is not null and exists (
    select 1
      from public.crm_staff s
     where s.staff_user_id = auth.uid()
       and s.status = 'active'
       and s.owner_user_id = p_owner
       and coalesce((
             (case p_section
                when 'calendarios' then s.perm_calendarios_items
                when 'formularios' then s.perm_formularios_items
              end) -> (p_item::text) ->> 'edit'
           )::boolean, false)
  );
$$;

revoke all on function public.staff_can_edit_item(uuid, text, uuid) from public, anon;
grant execute on function public.staff_can_edit_item(uuid, text, uuid) to authenticated;

-- ─── Calendarios ─────────────────────────────────────────────────────────────

drop policy if exists "Staff edita calendario asignado" on public.crm_calendar_config;
create policy "Staff edita calendario asignado" on public.crm_calendar_config
  for update to authenticated
  using (public.staff_can_edit_item(user_id, 'calendarios', id))
  with check (public.staff_can_edit_item(user_id, 'calendarios', id));

drop policy if exists "Staff crea citas de calendario asignado" on public.crm_appointments;
create policy "Staff crea citas de calendario asignado" on public.crm_appointments
  for insert to authenticated
  with check (public.staff_can_edit_item(user_id, 'calendarios', calendar_id));

drop policy if exists "Staff edita citas de calendario asignado" on public.crm_appointments;
create policy "Staff edita citas de calendario asignado" on public.crm_appointments
  for update to authenticated
  using (public.staff_can_edit_item(user_id, 'calendarios', calendar_id))
  with check (public.staff_can_edit_item(user_id, 'calendarios', calendar_id));

drop policy if exists "Staff elimina citas de calendario asignado" on public.crm_appointments;
create policy "Staff elimina citas de calendario asignado" on public.crm_appointments
  for delete to authenticated
  using (public.staff_can_edit_item(user_id, 'calendarios', calendar_id));

drop policy if exists "Staff crea bloqueos de calendario asignado" on public.crm_blocked_slots;
create policy "Staff crea bloqueos de calendario asignado" on public.crm_blocked_slots
  for insert to authenticated
  with check (public.staff_can_edit_item(user_id, 'calendarios', calendar_id));

drop policy if exists "Staff edita bloqueos de calendario asignado" on public.crm_blocked_slots;
create policy "Staff edita bloqueos de calendario asignado" on public.crm_blocked_slots
  for update to authenticated
  using (public.staff_can_edit_item(user_id, 'calendarios', calendar_id))
  with check (public.staff_can_edit_item(user_id, 'calendarios', calendar_id));

drop policy if exists "Staff elimina bloqueos de calendario asignado" on public.crm_blocked_slots;
create policy "Staff elimina bloqueos de calendario asignado" on public.crm_blocked_slots
  for delete to authenticated
  using (public.staff_can_edit_item(user_id, 'calendarios', calendar_id));

-- ─── Formularios ─────────────────────────────────────────────────────────────

drop policy if exists "Staff edita formulario asignado" on public.crm_forms;
create policy "Staff edita formulario asignado" on public.crm_forms
  for update to authenticated
  using (public.staff_can_edit_item(user_id, 'formularios', id))
  with check (public.staff_can_edit_item(user_id, 'formularios', id));
