-- Las tarjetas ya no tienen pantalla propia: se ven dentro de la ficha del contacto (ContactCards).
--  · Al borrar un contacto se borran sus tarjetas (antes quedaban huérfanas, invisibles, con el texto cifrado hasta los 14 días).
--  · Al fusionar dos contactos las tarjetas del eliminado pasan al que se queda: el superadmin puede cambiar SOLO contact_id
--    (permiso por columna; el resto de columnas, incluida `vault`, sigue siendo cosa de las Edge Functions).

alter table public.crm_card_submissions drop constraint crm_card_submissions_contact_id_fkey;
alter table public.crm_card_submissions add constraint crm_card_submissions_contact_id_fkey
  foreign key (contact_id) references public.crm_contacts(id) on delete cascade;

grant update (contact_id) on public.crm_card_submissions to authenticated;
create policy "Superadmin reasigna sus tarjetas" on public.crm_card_submissions for update to authenticated
  using (public.is_acrosoft_admin() and auth.uid() = user_id)
  with check (public.is_acrosoft_admin() and auth.uid() = user_id);
