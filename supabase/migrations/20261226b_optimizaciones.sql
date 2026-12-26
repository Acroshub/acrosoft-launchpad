-- Días de optimización de cada cliente con servicio (solo superadmin, cuenta principal).
-- Cada registro puede llevar recordatorios push a los 3 y/o 7 días: son filas de crm_push_reminders enlazadas,
-- así que los envía el mismo cron (send-push-reminders) y se ven en la ficha y en Pendientes.

create table public.crm_optimizations (
  id             uuid primary key default gen_random_uuid(),
  created_at     timestamptz not null default now(),
  user_id        uuid not null references auth.users(id) on delete cascade,
  contact_id     uuid not null references public.crm_contacts(id) on delete cascade,
  done_on        date not null,
  follow_up_days int[] not null default '{}' check (follow_up_days <@ array[3, 7]),
  unique (user_id, contact_id, done_on)
);
create index crm_optimizations_contact_id_idx on public.crm_optimizations (contact_id);

alter table public.crm_optimizations enable row level security;

create policy "Solo superadmin crm_optimizations" on public.crm_optimizations for all to authenticated
  using (public.is_acrosoft_admin() and auth.uid() = user_id)
  with check (public.is_acrosoft_admin() and auth.uid() = user_id);

create policy "cuenta_activa" on public.crm_optimizations as restrictive for all to authenticated
  using ((select public.current_account_id()) is null or user_id = (select public.current_account_id()))
  with check ((select public.current_account_id()) is null or user_id = (select public.current_account_id()));

alter table public.crm_push_reminders
  add column optimization_id uuid references public.crm_optimizations(id) on delete cascade;
create index crm_push_reminders_optimization_id_idx on public.crm_push_reminders (optimization_id) where optimization_id is not null;

-- Registro y recordatorios en una sola transacción. security invoker: manda la RLS de arriba.
-- p_reminders: [{ "remind_at": timestamptz, "title": text, "message": text }]
create function public.register_optimization(
  p_contact_id uuid, p_done_on date, p_days int[], p_reminders jsonb, p_replace_pending boolean
) returns uuid
language plpgsql security invoker set search_path = ''
as $$
declare
  v_id uuid;
begin
  -- Registrar dos veces el mismo día reemplaza ese registro (y sus recordatorios, en cascada).
  delete from public.crm_optimizations
   where user_id = auth.uid() and contact_id = p_contact_id and done_on = p_done_on;

  -- Una optimización nueva deja sin sentido las revisiones pendientes de las anteriores.
  if p_replace_pending then
    delete from public.crm_push_reminders r
     using public.crm_optimizations o
     where r.optimization_id = o.id and r.status = 'pending'
       and o.user_id = auth.uid() and o.contact_id = p_contact_id and o.done_on < p_done_on;
  end if;

  insert into public.crm_optimizations (user_id, contact_id, done_on, follow_up_days)
  values (auth.uid(), p_contact_id, p_done_on, p_days)
  returning id into v_id;

  insert into public.crm_push_reminders (user_id, contact_id, optimization_id, title, message, remind_at)
  select auth.uid(), p_contact_id, v_id, x.title, x.message, x.remind_at
    from jsonb_to_recordset(p_reminders) as x(remind_at timestamptz, title text, message text);

  return v_id;
end;
$$;

revoke all on function public.register_optimization(uuid, date, int[], jsonb, boolean) from public, anon;
grant execute on function public.register_optimization(uuid, date, int[], jsonb, boolean) to authenticated;
