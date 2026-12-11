-- Plantillas: la vista muestra todas las plantillas de la WABA (no solo Marketing).
-- La sincronización importa las que existen en Meta y faltan en el CRM, incluidas
-- las de Autenticación y las que tienen encabezado de ubicación.

alter table public.crm_wa_templates drop constraint crm_wa_templates_category_check;
alter table public.crm_wa_templates add constraint crm_wa_templates_category_check
  check (category in ('MARKETING', 'UTILITY', 'AUTHENTICATION'));

alter table public.crm_wa_templates drop constraint crm_wa_templates_header_type_check;
alter table public.crm_wa_templates add constraint crm_wa_templates_header_type_check
  check (header_type in ('NONE', 'TEXT', 'IMAGE', 'VIDEO', 'DOCUMENT', 'LOCATION'));

-- Automatizaciones: solo plantillas que el CRM sabe enviar (variables únicamente en
-- el cuerpo). Misma regla que isSendableTemplate en src/lib/waTemplates.ts.
create or replace function public.admin_wa_templates()
returns table (id uuid, name text, language text, body_text text, variable_labels jsonb)
language sql stable security definer set search_path = public as $$
  select t.id, t.name, t.language, t.body_text, t.variable_labels
    from public.crm_wa_templates t
   where public.is_acrosoft_admin() and t.user_id = public.get_admin_user_id() and t.meta_status = 'APPROVED'
     and t.category <> 'AUTHENTICATION'
     and (t.header_type = 'NONE' or (t.header_type = 'TEXT' and coalesce(t.header_text, '') not like '%{{%'))
     and not exists (
       select 1 from jsonb_array_elements(t.buttons) b
        where coalesce(b->>'type', '') not in ('QUICK_REPLY', 'PHONE_NUMBER', 'URL')
           or (b->>'type' = 'URL' and coalesce(b->>'url', '') like '%{{%')
     )
   order by t.name;
$$;

revoke all on function public.admin_wa_templates() from public, anon;
grant execute on function public.admin_wa_templates() to authenticated;
