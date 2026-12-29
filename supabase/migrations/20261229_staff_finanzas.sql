-- Staff de la cuenta principal: Ventas, Rentabilidad y Expandlogy se pueden mostrar u ocultar por persona.
-- Mostrar una sección da acceso completo a ella. En subcuentas estos permisos no valen nada.

alter table public.crm_staff
  add column if not exists perm_ventas       jsonb not null default '{"read": false}',
  add column if not exists perm_rentabilidad jsonb not null default '{"read": false}',
  add column if not exists perm_expandlogy   jsonb not null default '{"read": false}';

-- ¿El que consulta es staff activo de la cuenta principal con esa sección visible?
create or replace function public.staff_finance_access(p_owner uuid, p_col text)
returns boolean language sql stable security definer set search_path = public as $$
  select p_owner = public.get_admin_user_id() and exists (
    select 1 from public.crm_staff s
     where s.staff_user_id = auth.uid() and s.owner_user_id = p_owner and s.status = 'active'
       and p_col in ('perm_ventas', 'perm_rentabilidad', 'perm_expandlogy')
       and coalesce((to_jsonb(s) -> p_col ->> 'read')::boolean, false));
$$;
revoke all on function public.staff_finance_access(uuid, text) from public, anon;
grant execute on function public.staff_finance_access(uuid, text) to authenticated;

-- Ventas (la política restrictiva «cuenta_activa» se sigue aplicando encima)
drop policy if exists "Staff lee ventas del dueno" on public.crm_sales;
create policy "Staff lee ventas del dueno" on public.crm_sales for select to authenticated
  using (public.staff_finance_access(user_id, 'perm_ventas') or public.staff_finance_access(user_id, 'perm_rentabilidad'));
create policy "Staff de finanzas crea ventas" on public.crm_sales for insert to authenticated
  with check (public.staff_finance_access(user_id, 'perm_ventas'));
create policy "Staff de finanzas edita ventas" on public.crm_sales for update to authenticated
  using (public.staff_finance_access(user_id, 'perm_ventas'))
  with check (public.staff_finance_access(user_id, 'perm_ventas'));
create policy "Staff de finanzas borra ventas" on public.crm_sales for delete to authenticated
  using (public.staff_finance_access(user_id, 'perm_ventas'));

-- Rentabilidad
create policy "Staff de rentabilidad" on public.crm_operating_costs for all to authenticated
  using (public.staff_finance_access(user_id, 'perm_rentabilidad'))
  with check (public.staff_finance_access(user_id, 'perm_rentabilidad'));
create policy "Staff de rentabilidad" on public.crm_sale_margins for all to authenticated
  using (public.staff_finance_access(user_id, 'perm_rentabilidad'))
  with check (public.staff_finance_access(user_id, 'perm_rentabilidad'));

-- Expandlogy
do $$
declare t text;
begin
  foreach t in array array['crm_work_sheets', 'crm_work_entries', 'crm_work_rates', 'crm_work_statements'] loop
    execute format('create policy "Staff de expandlogy" on public.%I for all to authenticated
      using (public.staff_finance_access(user_id, ''perm_expandlogy''))
      with check (public.staff_finance_access(user_id, ''perm_expandlogy''))', t);
  end loop;
end $$;
