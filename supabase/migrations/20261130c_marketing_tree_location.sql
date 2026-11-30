-- El formulario de /marketing-tree cambia el correo por «Ciudad, Estado y ZIP Code» (después del nombre del negocio; el WhatsApp queda al final).
-- El campo de correo se conserva como OPCIONAL para que los envíos anteriores sigan mostrando su etiqueta en el CRM.
UPDATE public.crm_forms
SET fields = '[
  {"id":"field_name","type":"text","label":"Nombre y Apellido","required":true},
  {"id":"field_business","type":"text","label":"Nombre del Negocio","required":true},
  {"id":"field_location","type":"text","label":"Ciudad, Estado y ZIP Code","required":true},
  {"id":"field_whatsapp","type":"phone","label":"Número de WhatsApp","required":true},
  {"id":"field_email","type":"email","label":"Correo Electrónico","required":false}
]'::jsonb
WHERE slug = 'marketing-tree' AND user_id = public.get_admin_user_id();
