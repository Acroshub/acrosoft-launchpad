-- Tarjetas ligadas al contacto del onboarding.
--  · /tarjeta ya no pide nombre, negocio ni plataforma: la tarjeta se asocia al contacto que llenó el onboarding (contact_id).
--  · crm_form_submissions guarda a qué contacto pertenece cada envío (así /tarjeta?s=<envío> sabe de quién es).
--  · find_contact_by_phone: busca un contacto por teléfono sin importar el formato (+1 305…, 3055550100, 13055550100) con comm_phone_key.
--    Lo usan crm-form-public (el onboarding se guarda en el contacto que ya tenga ese teléfono) y card-submit.

-- 1. Cada envío de formulario conoce a su contacto (si se pudo resolver)
alter table public.crm_form_submissions add column if not exists contact_id uuid references public.crm_contacts(id) on delete set null;

-- 2. Búsqueda de contacto por teléfono: solo con la service key (Edge Functions)
create or replace function public.find_contact_by_phone(p_user_id uuid, p_phone text) returns uuid
language sql stable security definer set search_path = public as $$
  select c.id
    from public.crm_contacts c
   where c.user_id = p_user_id
     and public.comm_phone_key(p_phone) is not null
     and public.comm_phone_key(c.phone) = public.comm_phone_key(p_phone)
   order by c.created_at asc nulls last
   limit 1;
$$;
revoke all on function public.find_contact_by_phone(uuid, text) from public, anon, authenticated;
grant execute on function public.find_contact_by_phone(uuid, text) to service_role;

-- 3. Tarjetas: sin plataforma (la tarjeta sirve para Facebook y Google) y con el contacto asociado.
--    La tabla acaba de crearse y está vacía: se puede cambiar sin migrar datos.
alter table public.crm_card_submissions drop column platform;
alter table public.crm_card_submissions add column contact_id uuid references public.crm_contacts(id) on delete set null;
create index crm_card_submissions_contact_idx on public.crm_card_submissions (contact_id);
grant select (contact_id) on public.crm_card_submissions to authenticated;
