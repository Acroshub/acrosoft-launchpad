-- Tareas: tablero tipo Kanban (columnas con tarjetas). Solo para el superadmin en su
-- cuenta principal: ni las subcuentas ni el staff las ven. Empieza vacío. Reemplaza al
-- antiguo pipeline (que se eliminó en agosto), pero solo la parte de tareas, sin contactos.

create table public.crm_task_boards (
  id         uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  user_id    uuid not null references auth.users(id) on delete cascade,
  name       text not null,
  columns    text[] not null default '{}'
);
create index crm_task_boards_user_id_idx on public.crm_task_boards (user_id);

create table public.crm_tasks (
  id          uuid primary key default gen_random_uuid(),
  created_at  timestamptz not null default now(),
  user_id     uuid not null references auth.users(id) on delete cascade,
  board_id    uuid not null references public.crm_task_boards(id) on delete cascade,
  title       text not null,
  description text,
  priority    text check (priority in ('low', 'medium', 'high')),
  stage       text not null,
  position    integer not null default 0,
  contact_id  uuid references public.crm_contacts(id) on delete set null
);
create index crm_tasks_board_id_idx on public.crm_tasks (board_id);
create index crm_tasks_user_id_idx on public.crm_tasks (user_id);
create index crm_tasks_contact_id_idx on public.crm_tasks (contact_id);

alter table public.crm_task_boards enable row level security;
alter table public.crm_tasks enable row level security;

-- ─── Políticas (las mismas en las dos tablas) ────────────────────────────────

do $$
declare t text;
begin
  foreach t in array array['crm_task_boards', 'crm_tasks'] loop
    -- Solo el superadmin, y solo sus propias filas (nada de subcuentas ni staff)
    execute format('create policy "Solo superadmin %1$s" on public.%1$I for all to authenticated
      using (public.is_acrosoft_admin() and auth.uid() = user_id)
      with check (public.is_acrosoft_admin() and auth.uid() = user_id)', t);

    -- Si está dentro de una subcuenta, no se ve nada de la cuenta principal (nunca concede acceso)
    execute format('create policy "cuenta_activa" on public.%I as restrictive for all to authenticated
      using ((select public.current_account_id()) is null or user_id = (select public.current_account_id()))
      with check ((select public.current_account_id()) is null or user_id = (select public.current_account_id()))', t);
  end loop;
end $$;
