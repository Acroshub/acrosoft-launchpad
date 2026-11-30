-- Formulario del CRM donde caen los pedidos de la landing /marketing-tree (cuenta del superadmin). Lo usa la Edge Function marketing-tree-request;
-- los ids de los campos deben coincidir con MT_FIELD (supabase/functions/_shared/marketing-tree.ts).
INSERT INTO public.crm_forms (user_id, name, slug, fields, submit_label, success_action, success_message, auto_tags, language)
SELECT public.get_admin_user_id(),
       'Marketing Tree Service · 1 mes gratis',
       'marketing-tree',
       '[
         {"id":"field_name","type":"text","label":"Nombre y Apellido","required":true},
         {"id":"field_business","type":"text","label":"Nombre del Negocio","required":true},
         {"id":"field_whatsapp","type":"phone","label":"Número de WhatsApp","required":true},
         {"id":"field_email","type":"email","label":"Correo Electrónico","required":true}
       ]'::jsonb,
       'Enviar',
       'popup',
       'Recibido',
       ARRAY['marketing-tree'],
       'es'
WHERE public.get_admin_user_id() IS NOT NULL
ON CONFLICT (slug) DO NOTHING;
