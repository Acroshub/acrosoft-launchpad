-- WhatsApp IA queda disponible solo para el superadmin.
-- Sin poder escribir crm_ai_agent_config, ninguna otra cuenta puede conectar
-- un número ni activar el agente, aunque llame a la API directamente.
drop policy if exists "Staff edita agente ia del dueno" on public.crm_ai_agent_config;
drop policy if exists "staff_read_ai_agent_config" on public.crm_ai_agent_config;
drop policy if exists "owner" on public.crm_ai_agent_config;

create policy "owner_read" on public.crm_ai_agent_config
  for select to authenticated
  using (user_id = auth.uid());

create policy "superadmin_write" on public.crm_ai_agent_config
  for all to authenticated
  using (user_id = auth.uid() and public.is_acrosoft_admin())
  with check (user_id = auth.uid() and public.is_acrosoft_admin());
