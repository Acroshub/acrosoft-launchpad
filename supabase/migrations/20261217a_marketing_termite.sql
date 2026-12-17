-- Landing /marketing-termite (copia de /marketing-tree para negocios de termite tenting): formulario del CRM, tabla de visitas del split test y aviso push.
-- Lo usa la Edge Function marketing-termite-request; los ids de los campos son los MISMOS que los de marketing-tree (MT_FIELD en
-- supabase/functions/_shared/marketing-tree.ts), porque el formulario es idéntico.

-- 1) Formulario del CRM donde caen los pedidos (cuenta del superadmin), con su propia etiqueta para no mezclarlos con los de tree service.
INSERT INTO public.crm_forms (user_id, name, slug, fields, submit_label, success_action, success_message, auto_tags, language)
SELECT public.get_admin_user_id(),
       'Marketing Termite Tenting · 1 mes gratis',
       'marketing-termite',
       '[
         {"id":"field_name","type":"text","label":"Nombre y Apellido","required":true},
         {"id":"field_business","type":"text","label":"Nombre del Negocio","required":true},
         {"id":"field_location","type":"text","label":"Ciudad, Estado y ZIP Code","required":true},
         {"id":"field_whatsapp","type":"phone","label":"Número de WhatsApp","required":true}
       ]'::jsonb,
       'Enviar',
       'popup',
       'Recibido',
       ARRAY['marketing-termite'],
       'es'
WHERE public.get_admin_user_id() IS NOT NULL
ON CONFLICT (slug) DO NOTHING;

-- 2) Split test (una pantalla «normal» vs. 3 pantallas «pasos»): cada visitante se cuenta UNA vez. Los leads NO viven aquí: quedan en crm_contacts con
-- la etiqueta marketing-termite-v-normal / marketing-termite-v-pasos. Solo escribe la Edge Function con service role (RLS activado y SIN policies).
CREATE TABLE IF NOT EXISTS public.marketing_termite_split_visits (
  visitor_id    uuid PRIMARY KEY,
  variant       text NOT NULL CHECK (variant IN ('normal', 'pasos')),
  first_seen_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.marketing_termite_split_visits ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.marketing_termite_split_visits FROM anon, authenticated;

-- Resultado del test por versión: visitantes únicos, leads y su porcentaje (se consulta desde el SQL editor / service role).
CREATE OR REPLACE VIEW public.marketing_termite_split_stats WITH (security_invoker = true) AS
WITH versions(variant) AS (VALUES ('normal'), ('pasos')),
visits AS (
  SELECT variant, count(*) AS visitantes FROM public.marketing_termite_split_visits GROUP BY variant
),
leads AS (
  SELECT v.variant, count(*) AS leads
  FROM versions v
  JOIN public.crm_contacts c ON ('marketing-termite-v-' || v.variant) = ANY (c.tags) AND c.user_id = public.get_admin_user_id()
  GROUP BY v.variant
)
SELECT v.variant,
       coalesce(vi.visitantes, 0) AS visitantes,
       coalesce(l.leads, 0)       AS leads,
       round(100.0 * coalesce(l.leads, 0) / nullif(vi.visitantes, 0), 1) AS pct_leads
FROM versions v
LEFT JOIN visits vi USING (variant)
LEFT JOIN leads l USING (variant)
ORDER BY v.variant;

REVOKE ALL ON public.marketing_termite_split_stats FROM anon, authenticated;

-- 3) Aviso push al superadmin con cada lead nuevo (la misma automatización de «Lead · Marketing Tree Service», pero de este formulario).
INSERT INTO public.crm_automations (user_id, name, status, activated_at, triggers, steps)
SELECT f.user_id,
       'Lead · Marketing Termite Tenting',
       'active',
       now(),
       jsonb_build_array(jsonb_build_object('id', 't1', 'type', 'form_submitted', 'config', jsonb_build_object('form_id', f.id))),
       $j$[{"id":"s1","type":"push","to":["superadmin"],"title":"🐜 Nuevo lead · Marketing Termite Tenting","body":"{{respuesta.Nombre y Apellido}} · {{respuesta.Nombre del Negocio}}\n{{respuesta.Ciudad, Estado y ZIP Code}} · {{respuesta.Número de WhatsApp}}","url":"/crm"}]$j$::jsonb
  FROM public.crm_forms f
 WHERE f.slug = 'marketing-termite'
   AND NOT EXISTS (SELECT 1 FROM public.crm_automations a WHERE a.user_id = f.user_id AND a.name = 'Lead · Marketing Termite Tenting');
