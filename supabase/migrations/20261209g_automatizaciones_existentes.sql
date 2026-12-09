-- Los avisos que antes iban fijos en el código pasan a ser automatizaciones visibles y editables en Comunicaciones.
-- Mismo texto que tenían. Cambio de destinatarios: los avisos de WhatsApp IA ya no van al staff (que no tiene acceso
-- a WhatsApp IA), solo al dueño de la cuenta (el superadmin).
-- Se aplica DESPUÉS de desplegar las funciones que emiten los eventos (si no, saldrían avisos duplicados un rato).

do $$
declare
  v_main uuid := 'ba68bd45-22b7-41de-87eb-e3562d7e4b03';
  v_push_aviso jsonb := '[{"id":"s1","type":"push","to":["owner"],"title":"{{aviso.titulo}}","body":"{{aviso.texto}}","url":"/crm"}]';
begin
  if exists (select 1 from public.crm_automations) then
    raise notice 'Ya hay automatizaciones: no se vuelven a crear las de partida.';
    return;
  end if;

  -- ── Landings (formularios de embudo) ──
  insert into public.crm_automations (user_id, name, status, trigger_type, trigger_config, steps) values
  (v_main, 'Pedido · Website Tree Service gratis', 'active', 'form_submitted',
   '{"form_id":"da2a8e67-361c-4912-babd-e011664d09b8"}',
   $j$[{"id":"s1","type":"push","to":["superadmin"],"title":"🌐 Nuevo pedido · Website Tree Service gratis","body":"{{respuesta.Nombre y Apellido}} · {{respuesta.Nombre del negocio}}\n{{respuesta.Ciudad y estado donde trabajan}}","url":"/crm"}]$j$),
  (v_main, 'Pedido · Website HVAC gratis', 'active', 'form_submitted',
   '{"form_id":"09f02cc5-36a0-4b5b-8a78-72f983c05770"}',
   $j$[{"id":"s1","type":"push","to":["superadmin"],"title":"🌐 Nuevo pedido · Website HVAC gratis","body":"{{respuesta.Nombre y Apellido}} · {{respuesta.Nombre del negocio}}\n{{respuesta.Ciudad y estado donde trabajan}}","url":"/crm"}]$j$),
  (v_main, 'Lead · Marketing Tree Service', 'active', 'form_submitted',
   '{"form_id":"094d415d-f082-4785-b4ba-0cc3adc4a95e"}',
   $j$[{"id":"s1","type":"push","to":["superadmin"],"title":"🌳 Nuevo lead · Marketing Tree Service","body":"{{respuesta.Nombre y Apellido}} · {{respuesta.Nombre del Negocio}}\n{{respuesta.Ciudad, Estado y ZIP Code}} · {{respuesta.Número de WhatsApp}}","url":"/crm"}]$j$);

  -- ── Citas en el calendario del superadmin (consultoría gratis o cualquier otra) ──
  insert into public.crm_automations (user_id, name, status, trigger_type, trigger_config, steps) values
  (v_main, 'Nueva cita en mi calendario', 'active', 'appointment_booked', '{}',
   $j$[{"id":"s1","type":"condition","match":"all","rules":[{"field":"contacto.etiquetas","op":"contains","value":"consultoria-mkt-tree"}],
        "yes":[{"id":"s2","type":"push","to":["superadmin"],"title":"📅 Nueva cita · Consultoría gratis","body":"{{contacto.nombre}} · {{contacto.empresa}}\n{{cita.fecha_hora}}","url":"/crm"}],
        "no":[{"id":"s3","type":"push","to":["superadmin"],"title":"📅 Nueva cita","body":"{{contacto.nombre}} · {{contacto.empresa}}\n{{cita.fecha_hora}}","url":"/crm"}]}]$j$);

  -- ── Citas en los calendarios de cada subcuenta: aviso al superadmin ──
  insert into public.crm_automations (user_id, name, status, trigger_type, trigger_config, steps)
  select distinct c.user_id, 'Aviso de nueva cita al superadmin', 'active', 'appointment_booked', '{}'::jsonb,
         $j$[{"id":"s1","type":"push","to":["superadmin"],"title":"📅 Nueva cita · {{cuenta.nombre}}","body":"{{contacto.nombre}}\n{{cita.fecha_hora}}","url":"{{cita.enlace}}"}]$j$::jsonb
    from public.crm_calendar_config c
    join public.crm_client_accounts a on a.client_user_id = c.user_id and a.deleted_at is null
   where c.user_id <> v_main;

  -- ── WhatsApp IA (solo la cuenta principal) ──
  insert into public.crm_automations (user_id, name, status, trigger_type, trigger_config, steps) values
  (v_main, 'Mensaje nuevo en WhatsApp IA', 'active', 'wa_message_received', '{}',
   '[{"id":"s1","type":"push","to":["owner"],"title":"{{mensaje.icono_modo}} {{mensaje.remitente}}","body":"{{mensaje.texto}}","url":"/crm"}]'),
  (v_main, 'Chat pasa a humano', 'active', 'wa_human_handoff', '{}', v_push_aviso),
  (v_main, 'Cliente quiere comprar', 'active', 'wa_purchase_intent', '{}', v_push_aviso),
  (v_main, 'Comprobante de pago recibido', 'active', 'wa_payment_received', '{}', v_push_aviso),
  (v_main, 'Venta del agente IA', 'active', 'wa_sale_registered', '{}', v_push_aviso),
  (v_main, 'Venta no registrada', 'active', 'wa_sale_failed', '{}', v_push_aviso),
  (v_main, 'Entrega fallida al cliente', 'active', 'wa_delivery_failed', '{}', v_push_aviso);
end $$;
