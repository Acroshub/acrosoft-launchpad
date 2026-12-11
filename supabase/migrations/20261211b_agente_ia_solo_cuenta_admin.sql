-- WhatsApp IA es solo del superadmin: ninguna otra cuenta tiene configuración del agente.
-- RLS ya impedía que otra cuenta la escribiera (20261208f), pero quedaba una fila creada
-- antes con los valores por defecto (agente apagado y sin WhatsApp conectado).

delete from public.crm_ai_agent_config
 where user_id is distinct from public.get_admin_user_id()
   and waba_id is null and phone_number_id is null and is_active is not true;

-- Ni siquiera con el service key se crea configuración para otra cuenta.
create or replace function public.crm_ai_agent_config_solo_admin()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.user_id is distinct from public.get_admin_user_id() then
    raise exception 'WhatsApp IA es solo del superadmin';
  end if;
  return new;
end;
$$;
revoke all on function public.crm_ai_agent_config_solo_admin() from public, anon, authenticated;

drop trigger if exists trg_ai_agent_config_solo_admin on public.crm_ai_agent_config;
create trigger trg_ai_agent_config_solo_admin
  before insert or update of user_id on public.crm_ai_agent_config
  for each row execute function public.crm_ai_agent_config_solo_admin();

-- Eventos a Meta retirados: las etiquetas sugeridas ya no llevan evento.
create or replace function public.seed_suggested_labels()
returns void language plpgsql security definer set search_path = public as $$
declare
  uid uuid := auth.uid();
  done boolean;
begin
  if uid is null then return; end if;
  select suggested_labels_seeded into done from public.crm_ai_agent_config where user_id = uid;
  if done is distinct from false then return; end if;  -- sin config o ya sembradas

  insert into public.crm_wa_labels (user_id, name, color, hint, status)
  select uid, v.name, v.color, v.hint, 'draft'
  from (values
    ('Interesado', '#3b82f6', 'cuando el cliente muestra interés claro en el producto y pide más información o el precio'),
    ('Calificado', '#8b5cf6', 'cuando el cliente confirma que el producto le sirve y tiene intención real de comprar'),
    ('Inició pago', '#f97316', 'cuando el cliente pide los datos de pago o el enlace para pagar'),
    ('Compra',     '#22c55e', 'cuando el cliente confirma que realizó el pago')
  ) as v(name, color, hint)
  where not exists (
    select 1 from public.crm_wa_labels l where l.user_id = uid and lower(l.name) = lower(v.name)
  );

  update public.crm_ai_agent_config set suggested_labels_seeded = true where user_id = uid;
end;
$$;

-- Cron de eventos a Meta: sin etiquetas con evento, ya no tiene trabajo.
select cron.unschedule(jobid) from cron.job where jobname = 'wa-meta-events';
