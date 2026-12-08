-- Ventas pasa a ser solo del superadmin.
-- Las demás cuentas (y el staff) ya no pueden crear, editar ni borrar ventas.
-- Las Edge Functions escriben con service role, que no pasa por estas políticas.
drop policy if exists "Users manage own sales" on public.crm_sales;
drop policy if exists "Staff crea ventas del dueno" on public.crm_sales;
drop policy if exists "Staff edita ventas del dueno" on public.crm_sales;
drop policy if exists "Staff elimina ventas del dueno" on public.crm_sales;

create policy "Dueno lee sus ventas" on public.crm_sales
  for select using (auth.uid() = user_id);
create policy "Superadmin crea ventas" on public.crm_sales
  for insert with check (auth.uid() = user_id and public.is_acrosoft_admin());
create policy "Superadmin edita ventas" on public.crm_sales
  for update using (auth.uid() = user_id and public.is_acrosoft_admin())
  with check (auth.uid() = user_id and public.is_acrosoft_admin());
create policy "Superadmin borra ventas" on public.crm_sales
  for delete using (auth.uid() = user_id and public.is_acrosoft_admin());
