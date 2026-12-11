-- Automatizaciones: disparador «Sin respuesta» (WhatsApp IA). Reemplaza al Seguimiento
-- Automático de WhatsApp IA, que tenía su propio motor (process-wa-automations).

-- Conversaciones cuyo último mensaje DEL CLIENTE cumplió p_offset_minutes de antigüedad
-- en la última media hora (o desde que se activó la automatización). Se mira el último
-- mensaje con role = 'user', no last_message_at: ese campo lo mueven también la IA, los
-- envíos manuales y las propias automatizaciones.
create or replace function public.automation_due_no_reply(p_user uuid, p_offset_minutes integer, p_since timestamptz)
returns table (conversation_id uuid, contact_id uuid, phone text, contact_name text, mode text,
               last_user_at timestamptz, last_text text)
language sql stable security definer set search_path = public as $$
  select c.id, c.contact_id, c.phone, c.contact_name, c.mode, m.created_at, m.content
    from public.crm_wa_conversations c
    cross join lateral (
      select mm.created_at, mm.content
        from public.crm_wa_messages mm
       where mm.conversation_id = c.id and mm.role = 'user'
       order by mm.created_at desc
       limit 1
    ) m
   where c.user_id = p_user
     -- last_message_at nunca es anterior al último mensaje del cliente: acota la búsqueda.
     and c.last_message_at >= now() - make_interval(mins => p_offset_minutes) - interval '30 minutes'
     and m.created_at + make_interval(mins => p_offset_minutes) <= now()
     and m.created_at + make_interval(mins => p_offset_minutes) > greatest(p_since, now() - interval '30 minutes');
$$;

revoke all on function public.automation_due_no_reply(uuid, integer, timestamptz) from public, anon, authenticated;
grant execute on function public.automation_due_no_reply(uuid, integer, timestamptz) to service_role;

-- El Seguimiento Automático deja de existir (0 seguimientos guardados): su cron se apaga.
-- Las tablas crm_wa_automations / crm_wa_automation_queue se conservan vacías.
select cron.unschedule(jobid) from cron.job where jobname = 'process-wa-automations';
