-- Visual Ads: crear la llave de la extensión fallaba con «No autorizado» en la cuenta principal.
--
-- La app manda x-account-id en TODA consulta, también en la cuenta principal (con el id del propio superadmin),
-- así que current_account_id() nunca es null para quien está logueado. «Dentro de una subcuenta» significa que la
-- cuenta activa es OTRA distinta de la suya.
create or replace function public.create_visual_ads_key(p_label text default 'Extensión de Chrome')
returns text
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_uid   uuid := auth.uid();
  v_token text;
begin
  if v_uid is null or not public.is_acrosoft_admin() then
    raise exception 'No autorizado' using errcode = '42501';
  end if;
  -- Solo desde la cuenta principal, no dentro de una subcuenta
  if public.current_account_id() is not null and public.current_account_id() <> v_uid then
    raise exception 'No autorizado' using errcode = '42501';
  end if;

  v_token := 'vad_' || encode(extensions.gen_random_bytes(24), 'hex');
  insert into public.crm_extension_keys (user_id, label, key_hash, key_hint)
  values (
    v_uid,
    coalesce(nullif(btrim(left(p_label, 60)), ''), 'Extensión de Chrome'),
    encode(extensions.digest(v_token, 'sha256'), 'hex'),
    right(v_token, 4)
  );
  return v_token;
end $$;
revoke all on function public.create_visual_ads_key(text) from public, anon;
grant execute on function public.create_visual_ads_key(text) to authenticated;
