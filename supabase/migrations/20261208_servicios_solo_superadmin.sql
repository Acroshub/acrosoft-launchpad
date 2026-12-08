-- Los servicios pasan a ser solo del superadmin.
-- Las demás cuentas (y el staff) pueden seguir leyendo los que ya existían, pero no crear, editar ni borrar.
drop policy if exists "Users manage own services" on public.crm_services;
drop policy if exists "Staff crea servicios del dueno" on public.crm_services;
drop policy if exists "Staff edita servicios del dueno" on public.crm_services;
drop policy if exists "Staff elimina servicios del dueno" on public.crm_services;

create policy "Dueno lee sus servicios" on public.crm_services
  for select using (auth.uid() = user_id);
create policy "Superadmin crea servicios" on public.crm_services
  for insert with check (auth.uid() = user_id and public.is_acrosoft_admin());
create policy "Superadmin edita servicios" on public.crm_services
  for update using (auth.uid() = user_id and public.is_acrosoft_admin())
  with check (auth.uid() = user_id and public.is_acrosoft_admin());
create policy "Superadmin borra servicios" on public.crm_services
  for delete using (auth.uid() = user_id and public.is_acrosoft_admin());

-- Campos retirados del servicio (sin datos útiles; ningún código desplegado los lee tras este cambio).
alter table public.crm_services
  drop column if exists delivery_time,
  drop column if exists benefits,
  drop column if exists is_recommended,
  drop column if exists show_on_landing,
  drop column if exists is_saas;
