-- Visual Ads: anuncios de la Biblioteca de Meta guardados con la extensión de Chrome.
-- Solo el superadmin en su cuenta principal (ni subcuentas ni staff). Mismas reglas que Ad Accounts / Tareas.
-- Se guardan REFERENCIAS (las URLs de imagen/video de Meta, que caducan en días o semanas) y una miniatura chica
-- propia en Storage, para que el tablero nunca tenga huecos. El video/imagen completos no se copian.

create table public.crm_visual_ads (
  id                 uuid primary key default gen_random_uuid(),
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  user_id            uuid not null references auth.users(id) on delete cascade,
  -- ID del anuncio en la Biblioteca; con él se arma el link público https://www.facebook.com/ads/library/?id=<ID>
  ad_library_id      text not null check (ad_library_id ~ '^[0-9]{5,25}$'),
  page_id            text check (page_id is null or page_id ~ '^[0-9]{3,25}$'),
  page_name          text not null default '' check (length(page_name) <= 200),
  body               text not null default '' check (length(body) <= 5000),
  headline           text not null default '' check (length(headline) <= 500),
  cta                text not null default '' check (length(cta) <= 100),
  landing_url        text not null default '' check (length(landing_url) <= 2000),
  platforms          text[] not null default '{}' check (cardinality(platforms) <= 10),
  format             text not null default 'image' check (format in ('image', 'video', 'carousel')),
  is_active          boolean not null default true,
  started_at         date,
  ended_at           date,
  -- [{ "type": "image" | "video", "url": "https://…", "poster": "https://…" }]; las URLs caducan, se renuevan al volver a guardar
  media              jsonb not null default '[]'::jsonb check (jsonb_typeof(media) = 'array' and jsonb_array_length(media) <= 20),
  media_refreshed_at timestamptz not null default now(),
  -- Miniatura propia (bucket visual-ads, carpeta = user_id)
  thumb_path         text check (thumb_path is null or length(thumb_path) <= 300),
  thumb_w            integer check (thumb_w is null or thumb_w between 1 and 4000),
  thumb_h            integer check (thumb_h is null or thumb_h between 1 and 4000),
  is_favorite        boolean not null default false,
  tags               text[] not null default '{}' check (cardinality(tags) <= 30),
  unique (user_id, ad_library_id)
);
create index crm_visual_ads_user_created_idx on public.crm_visual_ads (user_id, created_at desc);
create index crm_visual_ads_tags_idx on public.crm_visual_ads using gin (tags);

create trigger crm_visual_ads_updated_at before update on public.crm_visual_ads
  for each row execute function public.set_updated_at();

-- Llaves de la extensión: solo se guarda el hash (sha256) del token; el token se muestra una vez al crearlo.
create table public.crm_extension_keys (
  id           uuid primary key default gen_random_uuid(),
  created_at   timestamptz not null default now(),
  user_id      uuid not null references auth.users(id) on delete cascade,
  label        text not null default 'Extensión de Chrome' check (length(btrim(label)) between 1 and 60),
  key_hash     text not null unique check (key_hash ~ '^[0-9a-f]{64}$'),
  key_hint     text not null check (length(key_hint) = 4),
  last_used_at timestamptz,
  revoked_at   timestamptz
);
create index crm_extension_keys_user_idx on public.crm_extension_keys (user_id);

alter table public.crm_visual_ads enable row level security;
alter table public.crm_extension_keys enable row level security;

do $$
declare t text;
begin
  foreach t in array array['crm_visual_ads', 'crm_extension_keys'] loop
    -- Solo el superadmin, y solo sus propias filas
    execute format('create policy "Solo superadmin %1$s" on public.%1$I for all to authenticated
      using (public.is_acrosoft_admin() and auth.uid() = user_id)
      with check (public.is_acrosoft_admin() and auth.uid() = user_id)', t);

    -- Dentro de una subcuenta no se ve nada de la cuenta principal (nunca concede acceso)
    execute format('create policy "cuenta_activa" on public.%I as restrictive for all to authenticated
      using ((select public.current_account_id()) is null or user_id = (select public.current_account_id()))
      with check ((select public.current_account_id()) is null or user_id = (select public.current_account_id()))', t);
  end loop;
end $$;

revoke all on public.crm_visual_ads, public.crm_extension_keys from anon;

-- Las llaves no se crean ni se leen enteras desde el navegador: el hash nunca sale, el alta es por la RPC de abajo.
revoke all on public.crm_extension_keys from authenticated;
grant select (id, created_at, label, key_hint, last_used_at, revoked_at) on public.crm_extension_keys to authenticated;
grant update (revoked_at) on public.crm_extension_keys to authenticated;
grant delete on public.crm_extension_keys to authenticated;

-- Crea una llave y devuelve el token en claro UNA sola vez.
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
  if public.current_account_id() is not null then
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

-- Bucket privado de miniaturas (≤ 200 KB cada una). Las sube la Edge Function con service role;
-- el superadmin las lee con URLs firmadas y puede borrarlas. Storage v1.71 exige policy SELECT aunque no suba desde el navegador.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('visual-ads', 'visual-ads', false, 204800, array['image/jpeg', 'image/webp'])
on conflict (id) do nothing;

create policy "Superadmin lee miniaturas visual-ads" on storage.objects for select to authenticated
  using (bucket_id = 'visual-ads' and public.is_acrosoft_admin() and (storage.foldername(name))[1] = auth.uid()::text);
create policy "Superadmin borra miniaturas visual-ads" on storage.objects for delete to authenticated
  using (bucket_id = 'visual-ads' and public.is_acrosoft_admin() and (storage.foldername(name))[1] = auth.uid()::text);
