// Datos de Visual Ads: anuncios guardados con la extensión de Chrome y las llaves de esa extensión (solo superadmin, cuenta principal).
import { useMemo } from "react";
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/lib/supabase";
import type { VisualAdMedia } from "@/lib/visualAds";
import { useAccountId, useIsMainAdmin } from "./useAuth";

export interface VisualAd {
  id: string; created_at: string; ad_library_id: string;
  page_id: string | null; page_name: string; body: string; headline: string; cta: string; landing_url: string;
  platforms: string[]; format: "image" | "video" | "carousel";
  is_active: boolean; started_at: string | null; ended_at: string | null;
  media: VisualAdMedia[]; media_refreshed_at: string;
  thumb_path: string | null; thumb_w: number | null; thumb_h: number | null;
  is_favorite: boolean; tags: string[];
}

export interface ExtensionKey {
  id: string; created_at: string; label: string; key_hint: string; last_used_at: string | null; revoked_at: string | null;
}

const ADS = "crm_visual_ads";
const KEYS = "crm_extension_keys";
const BUCKET = "visual-ads";
const AD_COLUMNS = "id, created_at, ad_library_id, page_id, page_name, body, headline, cta, landing_url, platforms, format, " +
  "is_active, started_at, ended_at, media, media_refreshed_at, thumb_path, thumb_w, thumb_h, is_favorite, tags";

export const useVisualAds = () => {
  const accountId = useAccountId();
  const isMainAdmin = useIsMainAdmin();
  return useQuery({
    queryKey: [ADS, accountId],
    queryFn: async () => {
      const { data, error } = await supabase.from(ADS).select(AD_COLUMNS)
        .eq("user_id", accountId!).order("created_at", { ascending: false }).limit(2000);
      if (error) throw error;
      return (data ?? []) as unknown as VisualAd[];
    },
    enabled: !!accountId && isMainAdmin,
  });
};

// ─── Miniaturas ──────────────────────────────────────────────────────────────

const THUMB_TTL_SECONDS = 60 * 60 * 24;
/** Las URLs firmadas se reutilizan mientras les quede vida: si cambiaran en cada carga, el navegador bajaría todas las miniaturas otra vez. */
const signedUrlCache = new Map<string, { url: string; expiresAt: number }>();

/** Huella corta de la lista de rutas, para que la consulta se repita solo cuando cambian. */
const fingerprint = (s: string) => { let h = 5381; for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0; return `${s.length}:${h >>> 0}`; };

/** URL firmada de cada miniatura, por ruta del bucket privado. */
export const useVisualAdThumbs = (ads: Pick<VisualAd, "thumb_path">[]) => {
  const accountId = useAccountId();
  const isMainAdmin = useIsMainAdmin();
  const paths = useMemo(
    () => [...new Set(ads.map((a) => a.thumb_path).filter((p): p is string => !!p))].sort(),
    [ads],
  );
  const print = useMemo(() => fingerprint(paths.join("|")), [paths]);
  return useQuery({
    queryKey: ["visual_ads_thumbs", accountId, print],
    queryFn: async () => {
      const now = Date.now();
      const missing = paths.filter((p) => { const c = signedUrlCache.get(p); return !c || c.expiresAt - now < 60 * 60 * 1000; });
      for (let i = 0; i < missing.length; i += 100) {
        const { data, error } = await supabase.storage.from(BUCKET).createSignedUrls(missing.slice(i, i + 100), THUMB_TTL_SECONDS);
        if (error) throw error;
        for (const r of data ?? []) {
          if (r.signedUrl && r.path) signedUrlCache.set(r.path, { url: r.signedUrl, expiresAt: now + THUMB_TTL_SECONDS * 1000 });
        }
      }
      const out: Record<string, string> = {};
      for (const p of paths) { const c = signedUrlCache.get(p); if (c) out[p] = c.url; }
      return out;
    },
    enabled: paths.length > 0 && !!accountId && isMainAdmin,
    staleTime: 60 * 60 * 1000,
    placeholderData: keepPreviousData, // al guardar un anuncio nuevo, las miniaturas que ya se veían no parpadean
  });
};

// ─── Cambios sobre los anuncios ──────────────────────────────────────────────

export const useVisualAdMutations = () => {
  const qc = useQueryClient();
  const accountId = useAccountId();
  const key = [ADS, accountId];

  /** Favorito y etiquetas: cambian al instante en pantalla y la base los confirma después. */
  const update = useMutation({
    mutationFn: async ({ id, ...patch }: { id: string } & Partial<Pick<VisualAd, "is_favorite" | "tags">>) => {
      qc.setQueryData<VisualAd[]>(key, (old) => old?.map((a) => (a.id === id ? { ...a, ...patch } : a)));
      const { error } = await supabase.from(ADS).update(patch).eq("id", id);
      if (error) throw error;
    },
    onSettled: () => qc.invalidateQueries({ queryKey: key }),
  });

  /** Borra el anuncio y luego su miniatura: si fallara lo segundo queda un archivo suelto que nadie ve, no una tarjeta rota. */
  const remove = useMutation({
    mutationFn: async (ad: Pick<VisualAd, "id" | "thumb_path">) => {
      const { error } = await supabase.from(ADS).delete().eq("id", ad.id);
      if (error) throw error;
      if (ad.thumb_path) await supabase.storage.from(BUCKET).remove([ad.thumb_path]);
    },
    onSettled: () => qc.invalidateQueries({ queryKey: key }),
  });

  return { update, remove };
};

// ─── Llaves de la extensión ──────────────────────────────────────────────────

export const useExtensionKeys = () => {
  const accountId = useAccountId();
  const isMainAdmin = useIsMainAdmin();
  return useQuery({
    queryKey: [KEYS, accountId],
    queryFn: async () => {
      const { data, error } = await supabase.from(KEYS).select("id, created_at, label, key_hint, last_used_at, revoked_at")
        .eq("user_id", accountId!).order("created_at", { ascending: false });
      if (error) throw error;
      return (data ?? []) as ExtensionKey[];
    },
    enabled: !!accountId && isMainAdmin,
  });
};

export const useExtensionKeyMutations = () => {
  const qc = useQueryClient();
  const accountId = useAccountId();
  const refresh = () => qc.invalidateQueries({ queryKey: [KEYS, accountId] });

  /** Devuelve el token en claro: es la única vez que existe, la base solo guarda su hash. */
  const create = useMutation({
    mutationFn: async (label?: string): Promise<string> => {
      const { data, error } = await supabase.rpc("create_visual_ads_key", label ? { p_label: label } : {});
      if (error) throw error;
      return data as string;
    },
    onSettled: refresh,
  });

  const revoke = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from(KEYS).update({ revoked_at: new Date().toISOString() }).eq("id", id);
      if (error) throw error;
    },
    onSettled: refresh,
  });

  const remove = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from(KEYS).delete().eq("id", id);
      if (error) throw error;
    },
    onSettled: refresh,
  });

  return { create, revoke, remove };
};
