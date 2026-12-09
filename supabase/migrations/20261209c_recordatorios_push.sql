-- Recordatorios con notificación push, programados, para el superadmin.
-- Cuelgan de un contacto o de una tarea. Los envía la función send-push-reminders (pg_cron, cada minuto).
-- Solo el superadmin en su cuenta principal: ni subcuentas ni staff.

create table public.crm_push_reminders (
  id         uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  user_id    uuid not null references auth.users(id) on delete cascade,
  contact_id uuid references public.crm_contacts(id) on delete cascade,
  task_id    uuid references public.crm_tasks(id) on delete cascade,
  title      text not null,
  message    text not null default '',
  remind_at  timestamptz not null,
  status     text not null default 'pending' check (status in ('pending', 'sent', 'failed')),
  sent_at    timestamptz,
  error      text,
  -- Cuelga de un contacto o de una tarea, nunca de las dos ni de ninguna
  constraint crm_push_reminders_target check ((contact_id is not null) <> (task_id is not null))
);
create index crm_push_reminders_due_idx on public.crm_push_reminders (remind_at) where status = 'pending';
create index crm_push_reminders_user_id_idx on public.crm_push_reminders (user_id);
create index crm_push_reminders_contact_id_idx on public.crm_push_reminders (contact_id);
create index crm_push_reminders_task_id_idx on public.crm_push_reminders (task_id);

alter table public.crm_push_reminders enable row level security;

create policy "Solo superadmin crm_push_reminders" on public.crm_push_reminders for all to authenticated
  using (public.is_acrosoft_admin() and auth.uid() = user_id)
  with check (public.is_acrosoft_admin() and auth.uid() = user_id);

-- Si está dentro de una subcuenta, no se ve nada de la cuenta principal (nunca concede acceso)
create policy "cuenta_activa" on public.crm_push_reminders as restrictive for all to authenticated
  using ((select public.current_account_id()) is null or user_id = (select public.current_account_id()))
  with check ((select public.current_account_id()) is null or user_id = (select public.current_account_id()));
