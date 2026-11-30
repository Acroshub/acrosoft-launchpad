-- Split test de /marketing-tree: la landing de una pantalla («normal») y la de 3 pantallas («pasos») se reparten el tráfico 50/50.
--
-- Cada visitante se cuenta UNA vez (visitor_id = uuid guardado en su navegador) con la versión que le tocó. Los leads
-- NO viven aquí: quedan en crm_contacts con la etiqueta marketing-tree-v-normal / marketing-tree-v-pasos (ver marketing-tree-request).
-- Solo escribe la Edge Function con service role: RLS activado y SIN policies = ni anon ni authenticated leen ni escriben.
CREATE TABLE IF NOT EXISTS public.marketing_tree_split_visits (
  visitor_id    uuid PRIMARY KEY,
  variant       text NOT NULL CHECK (variant IN ('normal', 'pasos')),
  first_seen_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.marketing_tree_split_visits ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.marketing_tree_split_visits FROM anon, authenticated;

-- Resultado del test por versión: visitantes únicos, leads y su porcentaje. Se consulta desde el SQL editor / service role
-- (security_invoker: respeta el RLS de quien la consulta).
CREATE OR REPLACE VIEW public.marketing_tree_split_stats WITH (security_invoker = true) AS
WITH versions(variant) AS (VALUES ('normal'), ('pasos')),
visits AS (
  SELECT variant, count(*) AS visitantes FROM public.marketing_tree_split_visits GROUP BY variant
),
leads AS (
  SELECT v.variant, count(*) AS leads
  FROM versions v
  JOIN public.crm_contacts c ON ('marketing-tree-v-' || v.variant) = ANY (c.tags) AND c.user_id = public.get_admin_user_id()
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

REVOKE ALL ON public.marketing_tree_split_stats FROM anon, authenticated;
