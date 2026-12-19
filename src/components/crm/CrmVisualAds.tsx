// Visual Ads (solo superadmin en su cuenta principal): tablero tipo Pinterest con los anuncios que se guardan desde la
// Biblioteca de Anuncios de Meta con la extensión de Chrome. Se guardan referencias (las URLs de Meta caducan) y una miniatura
// chica propia; si el original ya no carga, se ve la miniatura. «Copiar link» da el link público del anuncio en la Biblioteca.
import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Check, ChevronLeft, ChevronRight, Copy, ExternalLink, ImageOff, Images, KeyRound, Layers, Loader2, Play, Plus, RefreshCw, Search, Star, Trash2, X,
} from "lucide-react";
import { toast } from "sonner";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import {
  useExtensionKeyMutations, useExtensionKeys, useVisualAdMutations, useVisualAdThumbs, useVisualAds, type VisualAd,
} from "@/hooks/useVisualAds";
import {
  countByFilter, durationLabel, hostOf, initials, libraryUrl, normalizeTag, relativeTime, selectAds, tagCounts,
  type AdFilter, type AdSort,
} from "@/lib/visualAds";
import { copyAdImage, imageSources } from "@/lib/copyImage";

const FILTERS: { id: AdFilter; label: string }[] = [
  { id: "all", label: "Todos" }, { id: "favorites", label: "Favoritos" }, { id: "active", label: "Activos" }, { id: "ended", label: "Terminados" },
];

const copyText = async (text: string, done: string) => {
  try { await navigator.clipboard.writeText(text); toast.success(done); } catch { toast.error("No se pudo copiar"); }
};

const fmtDate = (iso: string | null) =>
  iso ? new Date(`${iso}T00:00:00`).toLocaleDateString("es", { day: "numeric", month: "short", year: "numeric" }) : "";

/** El ancho de la tarjeta lo manda la columna; el alto sale de la proporción de la miniatura (acotada para que ninguna sea gigante). */
const ratioOf = (ad: Pick<VisualAd, "thumb_w" | "thumb_h">) =>
  ad.thumb_w && ad.thumb_h ? Math.min(1.9, Math.max(0.5, ad.thumb_w / ad.thumb_h)) : 4 / 5;

// ─── Piezas ───────────────────────────────────────────────────────────────────

const FilterChip = ({ active, label, count, onClick }: { active: boolean; label: string; count?: number; onClick: () => void }) => (
  <button type="button" role="radio" aria-checked={active} onClick={onClick}
    className={cn("h-9 px-3.5 rounded-full border text-sm font-medium whitespace-nowrap transition-colors flex items-center gap-2 shrink-0",
      active ? "bg-foreground text-background border-foreground" : "bg-card text-muted-foreground hover:text-foreground hover:bg-secondary")}>
    {label}
    {count !== undefined && <span className={cn("text-xs tabular-nums", active ? "text-background/70" : "text-muted-foreground/70")}>{count}</span>}
  </button>
);

const Avatar = ({ name, className }: { name: string; className?: string }) => (
  <span aria-hidden className={cn("h-7 w-7 rounded-full bg-secondary text-[10px] font-semibold text-muted-foreground flex items-center justify-center shrink-0", className)}>
    {initials(name)}
  </span>
);

const StatusDot = ({ active }: { active: boolean }) => (
  <span aria-hidden className={cn("h-1.5 w-1.5 rounded-full shrink-0", active ? "bg-emerald-500" : "bg-muted-foreground/40")} />
);

const FormatBadge = ({ format }: { format: VisualAd["format"] }) => {
  if (format === "image") return null;
  const Icon = format === "video" ? Play : Layers;
  return (
    <span className="absolute left-2 bottom-2 inline-flex items-center gap-1 rounded-full bg-black/65 text-white px-2 py-1 text-[11px] font-medium backdrop-blur-sm">
      <Icon size={11} fill={format === "video" ? "currentColor" : "none"} /> {format === "video" ? "Video" : "Carrusel"}
    </span>
  );
};

/** «Copiar imagen»: la original de Meta si todavía carga, si no la miniatura. Gira mientras baja y marca ✓ al terminar. */
const CopyImageButton = ({ ad, thumbUrl, variant }: { ad: VisualAd; thumbUrl: string | undefined; variant: "overlay" | "outline" }) => {
  const [state, setState] = useState<"idle" | "busy" | "done">("idle");
  const timer = useRef<ReturnType<typeof setTimeout>>();
  useEffect(() => () => clearTimeout(timer.current), []);
  const sources = imageSources(ad.media, thumbUrl);
  if (sources.length === 0) return null;

  const onCopy = async () => {
    if (state === "busy") return;
    setState("busy");
    try {
      const kind = await copyAdImage(sources);
      toast.success(kind === "thumb" ? "Miniatura copiada" : "Imagen copiada");
      setState("done");
      clearTimeout(timer.current);
      timer.current = setTimeout(() => setState("idle"), 1500);
    } catch (e) {
      toast.error(e instanceof Error && e.message === "Este navegador no copia imágenes" ? e.message : "No se pudo copiar la imagen");
      setState("idle");
    }
  };
  const Icon = state === "busy" ? Loader2 : state === "done" ? Check : Copy;
  const icon = <Icon size={variant === "overlay" ? 15 : 14} className={cn(state === "busy" && "animate-spin")} />;

  if (variant === "outline") {
    return (
      <Button type="button" variant="outline" className="gap-1.5" onClick={onCopy} aria-busy={state === "busy"}>
        {icon} Copiar imagen
      </Button>
    );
  }
  return (
    <button type="button" onClick={onCopy} aria-label="Copiar imagen" title="Copiar imagen" aria-busy={state === "busy"}
      className={cn(
        "absolute right-11 top-2 h-8 w-8 rounded-full flex items-center justify-center bg-black/55 text-white backdrop-blur-sm transition-opacity hover:bg-black/75",
        state === "idle" ? "md:opacity-0 md:group-hover:opacity-100 focus-visible:opacity-100" : "opacity-100",
      )}>
      {icon}
    </button>
  );
};

// ─── Tarjeta del tablero ──────────────────────────────────────────────────────

const AdCard = memo(function AdCard({ ad, thumbUrl, onOpen, onToggleFavorite }: {
  ad: VisualAd; thumbUrl: string | undefined; onOpen: (id: string) => void; onToggleFavorite: (ad: VisualAd) => void;
}) {
  const [loaded, setLoaded] = useState(false);
  const [broken, setBroken] = useState(false);
  const name = ad.page_name || "Sin nombre";
  return (
    <div className="mb-3 break-inside-avoid">
      <div className="group relative rounded-2xl border bg-card overflow-hidden transition-shadow hover:shadow-md">
        <button type="button" onClick={() => onOpen(ad.id)} aria-label={`Abrir anuncio de ${name}`} className="relative block w-full text-left">
          <div className="relative w-full bg-muted" style={{ aspectRatio: ratioOf(ad) }}>
            {thumbUrl && !broken ? (
              <img src={thumbUrl} alt="" loading="lazy" decoding="async" referrerPolicy="no-referrer"
                onLoad={() => setLoaded(true)} onError={() => setBroken(true)}
                className={cn("h-full w-full object-cover transition-opacity duration-300", loaded ? "opacity-100" : "opacity-0")} />
            ) : (
              <div className="absolute inset-0 flex items-center justify-center text-muted-foreground/50">
                <ImageOff size={22} />
              </div>
            )}
            <FormatBadge format={ad.format} />
          </div>
        </button>
        <button type="button" onClick={() => onToggleFavorite(ad)} aria-pressed={ad.is_favorite}
          aria-label={ad.is_favorite ? "Quitar de favoritos" : "Marcar como favorito"}
          className={cn(
            "absolute right-2 top-2 h-8 w-8 rounded-full flex items-center justify-center bg-black/55 text-white backdrop-blur-sm transition-opacity hover:bg-black/75",
            ad.is_favorite ? "opacity-100" : "md:opacity-0 md:group-hover:opacity-100 focus-visible:opacity-100",
          )}>
          <Star size={15} className={cn(ad.is_favorite && "fill-amber-400 text-amber-400")} />
        </button>
        <CopyImageButton ad={ad} thumbUrl={thumbUrl} variant="overlay" />
        <div className="flex items-center gap-2 px-3 py-2.5">
          <Avatar name={name} />
          <p className="min-w-0 flex-1 truncate text-sm font-medium">{name}</p>
          <p className="flex items-center gap-1.5 text-[11px] text-muted-foreground tabular-nums shrink-0">
            <StatusDot active={ad.is_active} />{durationLabel(ad)}
          </p>
        </div>
      </div>
    </div>
  );
});

// ─── Detalle ──────────────────────────────────────────────────────────────────

/** Imagen o video del anuncio desde la URL de Meta. Si ya caducó, se enseña la miniatura guardada. */
const MediaStage = ({ ad, thumbUrl }: { ad: VisualAd; thumbUrl: string | undefined }) => {
  const [index, setIndex] = useState(0);
  const [failed, setFailed] = useState<Set<number>>(new Set());
  const items = ad.media;
  const current = items[index];
  const useOriginal = !!current && !failed.has(index);
  const markFailed = () => setFailed((s) => new Set(s).add(index));
  const poster = current?.poster ?? thumbUrl;

  return (
    <div className="relative flex min-h-[16rem] items-center justify-center bg-muted/60">
      {useOriginal && current.type === "video" ? (
        <video key={current.url} src={current.url} poster={poster} controls playsInline preload="metadata" onError={markFailed}
          className="max-h-[60vh] md:max-h-[88vh] w-full bg-black object-contain" />
      ) : useOriginal ? (
        <img key={current.url} src={current.url} alt="" referrerPolicy="no-referrer" onError={markFailed}
          className="max-h-[60vh] md:max-h-[88vh] w-full object-contain" />
      ) : thumbUrl ? (
        <>
          <img src={thumbUrl} alt="" referrerPolicy="no-referrer" className="max-h-[60vh] md:max-h-[88vh] w-full object-contain" />
          <span className="absolute left-2 top-2 rounded-full bg-black/65 px-2 py-1 text-[11px] font-medium text-white">Miniatura</span>
        </>
      ) : (
        <ImageOff size={28} className="text-muted-foreground/50" />
      )}
      {items.length > 1 && (
        <>
          <button type="button" aria-label="Anterior" onClick={() => setIndex((i) => (i - 1 + items.length) % items.length)}
            className="absolute left-2 top-1/2 -translate-y-1/2 h-9 w-9 rounded-full bg-black/55 text-white flex items-center justify-center hover:bg-black/75">
            <ChevronLeft size={18} />
          </button>
          <button type="button" aria-label="Siguiente" onClick={() => setIndex((i) => (i + 1) % items.length)}
            className="absolute right-2 top-1/2 -translate-y-1/2 h-9 w-9 rounded-full bg-black/55 text-white flex items-center justify-center hover:bg-black/75">
            <ChevronRight size={18} />
          </button>
          <span className="absolute right-2 top-2 rounded-full bg-black/65 px-2 py-1 text-[11px] font-medium text-white tabular-nums">
            {index + 1}/{items.length}
          </span>
        </>
      )}
    </div>
  );
};

/** Etiquetas del anuncio: se quitan con la «×» y se añaden con «+». Cada cambio se guarda al instante. */
const TagEditor = ({ tags, suggestions, onChange }: { tags: string[]; suggestions: string[]; onChange: (tags: string[]) => void }) => {
  const [adding, setAdding] = useState(false);
  const [draft, setDraft] = useState("");

  const add = (raw: string) => {
    const tag = normalizeTag(raw);
    if (tag && !tags.includes(tag) && tags.length < 30) onChange([...tags, tag]);
    setDraft("");
  };
  const close = () => { if (draft.trim()) add(draft); setAdding(false); setDraft(""); };
  const quick = suggestions.filter((s) => !tags.includes(s)).slice(0, 8);

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-1.5">
        {tags.map((t) => (
          <span key={t} className="inline-flex items-center gap-1 rounded-full bg-secondary pl-2.5 pr-1 py-1 text-xs font-medium">
            {t}
            <button type="button" aria-label={`Quitar etiqueta ${t}`} onClick={() => onChange(tags.filter((x) => x !== t))}
              className="h-4 w-4 rounded-full flex items-center justify-center text-muted-foreground hover:bg-background hover:text-foreground">
              <X size={10} />
            </button>
          </span>
        ))}
        {adding ? (
          <Input autoFocus value={draft} maxLength={40} placeholder="Etiqueta" aria-label="Nueva etiqueta" className="h-8 w-36"
            onChange={(e) => setDraft(e.target.value)} onBlur={close}
            onKeyDown={(e) => {
              if (e.key === "Enter") { e.preventDefault(); add(draft); }
              if (e.key === "Escape") { setDraft(""); setAdding(false); }
            }} />
        ) : (
          <button type="button" onClick={() => setAdding(true)} aria-label="Añadir etiqueta"
            className="inline-flex h-7 items-center gap-1 rounded-full border border-dashed px-2.5 text-xs font-medium text-muted-foreground hover:text-foreground hover:bg-secondary">
            <Plus size={12} /> Etiqueta
          </button>
        )}
      </div>
      {adding && quick.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {quick.map((s) => (
            // onMouseDown: evita que el campo pierda el foco (y se cierre) antes de registrar el toque
            <button key={s} type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => add(s)}
              className="rounded-full border px-2.5 py-1 text-xs text-muted-foreground hover:text-foreground hover:bg-secondary">
              + {s}
            </button>
          ))}
        </div>
      )}
    </div>
  );
};

const AdDetail = ({ ad, thumbUrl, allTags, onClose }: { ad: VisualAd; thumbUrl: string | undefined; allTags: string[]; onClose: () => void }) => {
  const { update, remove } = useVisualAdMutations();
  const [confirmDelete, setConfirmDelete] = useState(false);
  const link = libraryUrl(ad.ad_library_id);
  const host = ad.landing_url ? hostOf(ad.landing_url) : "";
  const name = ad.page_name || "Sin nombre";

  const doDelete = () =>
    remove.mutate(ad, {
      onSuccess: () => { toast.success("Anuncio eliminado"); onClose(); },
      onError: () => toast.error("No se pudo eliminar"),
    });

  return (
    <div className="grid max-h-[92vh] overflow-y-auto md:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)] md:overflow-hidden">
      <MediaStage key={ad.id} ad={ad} thumbUrl={thumbUrl} />
      <div className="space-y-4 p-5 md:max-h-[92vh] md:overflow-y-auto">
        <div className="flex items-center gap-3 pr-6">
          <Avatar name={name} className="h-10 w-10 text-xs" />
          <div className="min-w-0">
            <p className="truncate font-semibold">{name}</p>
            <p className="flex items-center gap-1.5 text-xs text-muted-foreground tabular-nums">
              <StatusDot active={ad.is_active} />{durationLabel(ad)}
            </p>
          </div>
        </div>

        {(ad.started_at || ad.platforms.length > 0) && (
          <p className="text-xs text-muted-foreground">
            {ad.started_at && <>Desde {fmtDate(ad.started_at)}{!ad.is_active && ad.ended_at ? ` hasta ${fmtDate(ad.ended_at)}` : ""}</>}
            {ad.started_at && ad.platforms.length > 0 && " · "}
            <span className="capitalize">{ad.platforms.join(", ")}</span>
          </p>
        )}

        <div className="flex flex-wrap gap-2">
          <a href={link} target="_blank" rel="noopener noreferrer" className={cn(buttonVariants({ variant: "default" }), "gap-1.5")}>
            <ExternalLink size={14} /> Abrir en Meta
          </a>
          <Button type="button" variant="outline" className="gap-1.5" onClick={() => copyText(link, "Link copiado")}>
            <Copy size={14} /> Copiar link
          </Button>
          <CopyImageButton ad={ad} thumbUrl={thumbUrl} variant="outline" />
          <Button type="button" variant="outline" size="icon" aria-pressed={ad.is_favorite}
            aria-label={ad.is_favorite ? "Quitar de favoritos" : "Marcar como favorito"}
            onClick={() => update.mutate({ id: ad.id, is_favorite: !ad.is_favorite })}>
            <Star size={16} className={cn(ad.is_favorite && "fill-amber-400 text-amber-400")} />
          </Button>
        </div>

        {ad.headline && <p className="font-medium leading-snug">{ad.headline}</p>}
        {ad.body && <p className="max-h-56 overflow-y-auto whitespace-pre-wrap text-sm text-muted-foreground">{ad.body}</p>}

        {(ad.cta || host) && (
          <div className="flex flex-wrap items-center gap-2 text-xs">
            {ad.cta && <span className="rounded-md border px-2 py-1 font-medium">{ad.cta}</span>}
            {host && (
              <a href={ad.landing_url} target="_blank" rel="noopener noreferrer nofollow"
                className="inline-flex items-center gap-1 text-muted-foreground hover:text-foreground">
                {host} <ExternalLink size={11} />
              </a>
            )}
          </div>
        )}

        <TagEditor tags={ad.tags} suggestions={allTags}
          onChange={(tags) => update.mutate({ id: ad.id, tags }, { onError: () => toast.error("No se pudo guardar la etiqueta") })} />

        <div className="pt-1">
          <Button type="button" variant="ghost" className="gap-1.5 text-destructive hover:text-destructive" disabled={remove.isPending}
            onClick={() => (confirmDelete ? doDelete() : setConfirmDelete(true))}>
            {remove.isPending ? <Loader2 size={14} className="animate-spin" /> : <Trash2 size={14} />}
            {confirmDelete ? "¿Seguro? Toca otra vez" : "Eliminar"}
          </Button>
        </div>
      </div>
    </div>
  );
};

// ─── Llaves de la extensión ───────────────────────────────────────────────────

const KeysDialog = ({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) => {
  const { data: keys = [], isLoading } = useExtensionKeys();
  const { create, revoke, remove } = useExtensionKeyMutations();
  const [token, setToken] = useState<string | null>(null);
  const [confirmId, setConfirmId] = useState<string | null>(null);

  const makeKey = () =>
    create.mutate(undefined, {
      onSuccess: (t) => setToken(t),
      onError: () => toast.error("No se pudo crear la llave"),
    });
  const close = (o: boolean) => { if (!o) { setToken(null); setConfirmId(null); } onOpenChange(o); };

  return (
    <Dialog open={open} onOpenChange={close}>
      <DialogContent className="max-w-md" aria-describedby={undefined}>
        <DialogTitle className="flex items-center gap-2"><KeyRound size={16} /> Extensión de Chrome</DialogTitle>

        {token && (
          <div className="space-y-2 rounded-xl border border-emerald-500/30 bg-emerald-500/5 p-3">
            <p className="break-all font-mono text-xs" data-testid="new-key">{token}</p>
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs text-muted-foreground">Cópiala ahora: no se vuelve a mostrar.</p>
              <Button type="button" size="sm" className="gap-1.5" onClick={() => copyText(token, "Llave copiada")}><Copy size={13} /> Copiar</Button>
            </div>
          </div>
        )}

        <div className="space-y-2">
          {isLoading ? (
            <div className="flex justify-center py-6"><Loader2 size={16} className="animate-spin text-muted-foreground" /></div>
          ) : keys.length === 0 ? (
            <p className="py-4 text-center text-sm text-muted-foreground">Aún no hay llaves</p>
          ) : keys.map((k) => (
            <div key={k.id} className="flex items-center gap-3 rounded-xl border px-3 py-2.5">
              <KeyRound size={15} className={cn("shrink-0", k.revoked_at ? "text-muted-foreground/40" : "text-muted-foreground")} />
              <div className="min-w-0 flex-1">
                <p className={cn("font-mono text-sm tabular-nums", k.revoked_at && "text-muted-foreground line-through")}>•••• {k.key_hint}</p>
                <p className="text-xs text-muted-foreground">
                  {k.revoked_at ? "Revocada" : k.last_used_at ? `Usada ${relativeTime(k.last_used_at)}` : "Sin usar"}
                </p>
              </div>
              {k.revoked_at ? (
                <Button type="button" variant="ghost" size="icon" aria-label="Eliminar llave" onClick={() => remove.mutate(k.id)}>
                  <Trash2 size={15} />
                </Button>
              ) : (
                <Button type="button" variant="ghost" className="text-destructive hover:text-destructive"
                  onClick={() => { if (confirmId === k.id) { revoke.mutate(k.id); setConfirmId(null); } else setConfirmId(k.id); }}>
                  {confirmId === k.id ? "¿Seguro?" : "Revocar"}
                </Button>
              )}
            </div>
          ))}
        </div>

        <Button type="button" onClick={makeKey} disabled={create.isPending} className="gap-1.5">
          {create.isPending ? <Loader2 size={14} className="animate-spin" /> : <Plus size={14} />} Crear llave
        </Button>
      </DialogContent>
    </Dialog>
  );
};

// ─── Pantalla ─────────────────────────────────────────────────────────────────

const CrmVisualAds = () => {
  const { data: ads = [], isLoading, isFetching, refetch } = useVisualAds();
  const { data: thumbs } = useVisualAdThumbs(ads);
  const { update } = useVisualAdMutations();
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<AdFilter>("all");
  const [tag, setTag] = useState<string | null>(null);
  const [sort, setSort] = useState<AdSort>("recent");
  const [openId, setOpenId] = useState<string | null>(null);
  const [keysOpen, setKeysOpen] = useState(false);

  const tags = useMemo(() => tagCounts(ads), [ads]);
  const counts = useMemo(() => countByFilter(ads), [ads]);
  // Si la etiqueta elegida dejó de existir (se quitó del último anuncio), el filtro se suelta solo.
  const activeTag = tag && tags.some((t) => t.tag === tag) ? tag : null;
  const visible = useMemo(() => selectAds(ads, { search, filter, tag: activeTag, sort }), [ads, search, filter, activeTag, sort]);
  const opened = openId ? ads.find((a) => a.id === openId) ?? null : null;

  const onOpen = useCallback((id: string) => setOpenId(id), []);

  /** Trae lo guardado desde la extensión sin recargar la página; avisa cuántos anuncios llegaron. */
  const onRefresh = async () => {
    const before = new Set(ads.map((a) => a.id));
    const r = await refetch();
    if (r.error) { toast.error("No se pudo actualizar"); return; }
    const fresh = (r.data ?? []).filter((a) => !before.has(a.id)).length;
    toast.success(fresh === 0 ? "Todo al día" : fresh === 1 ? "1 anuncio nuevo" : `${fresh} anuncios nuevos`);
  };
  const onToggleFavorite = useCallback(
    (ad: VisualAd) => update.mutate({ id: ad.id, is_favorite: !ad.is_favorite }, { onError: () => toast.error("No se pudo guardar") }),
    [update],
  );

  return (
    <div className="space-y-5 max-w-[1600px]">
      <div className="flex items-center justify-between gap-3">
        <h1 className="text-xl font-semibold">Visual Ads</h1>
        <div className="flex items-center gap-2">
          <Button variant="outline" size="icon" aria-label="Actualizar" title="Actualizar" onClick={onRefresh} disabled={isFetching}>
            <RefreshCw size={15} className={cn(isFetching && "animate-spin")} />
          </Button>
          <Button variant="outline" className="gap-1.5" onClick={() => setKeysOpen(true)}><KeyRound size={15} /> Extensión</Button>
        </div>
      </div>

      {isLoading ? (
        <div className="flex justify-center py-16"><Loader2 size={18} className="animate-spin text-muted-foreground" /></div>
      ) : ads.length === 0 ? (
        <div className="rounded-2xl border border-dashed py-16 px-6 flex flex-col items-center gap-3 text-center">
          <Images size={28} className="text-muted-foreground/60" />
          <p className="text-sm text-muted-foreground max-w-xs">Los anuncios que guardes desde la Biblioteca de Meta aparecerán aquí.</p>
          <Button onClick={() => setKeysOpen(true)} className="gap-1.5"><KeyRound size={15} /> Conectar extensión</Button>
        </div>
      ) : (
        <>
          <div className="space-y-3">
            <div className="relative">
              <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
              <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Buscar marca, texto o etiqueta" aria-label="Buscar" className="pl-9 bg-card" />
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Filtrar anuncios">
                {FILTERS.map((f) => <FilterChip key={f.id} active={filter === f.id} label={f.label} count={counts[f.id]} onClick={() => setFilter(f.id)} />)}
              </div>
              <div className="ml-auto flex gap-2" role="radiogroup" aria-label="Ordenar">
                <FilterChip active={sort === "recent"} label="Recientes" onClick={() => setSort("recent")} />
                <FilterChip active={sort === "longest"} label="Más días" onClick={() => setSort("longest")} />
              </div>
            </div>
            {tags.length > 0 && (
              <div className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1" role="radiogroup" aria-label="Filtrar por etiqueta">
                {tags.map((t) => (
                  <FilterChip key={t.tag} active={activeTag === t.tag} label={t.tag} count={t.count} onClick={() => setTag(activeTag === t.tag ? null : t.tag)} />
                ))}
              </div>
            )}
          </div>

          {visible.length === 0 ? (
            <p className="py-10 text-center text-sm text-muted-foreground">Nada coincide</p>
          ) : (
            <div className="columns-2 gap-3 md:columns-3 xl:columns-4 2xl:columns-5">
              {visible.map((ad) => (
                <AdCard key={ad.id} ad={ad} thumbUrl={ad.thumb_path ? thumbs?.[ad.thumb_path] : undefined}
                  onOpen={onOpen} onToggleFavorite={onToggleFavorite} />
              ))}
            </div>
          )}
        </>
      )}

      <Dialog open={!!opened} onOpenChange={(o) => { if (!o) setOpenId(null); }}>
        <DialogContent className="max-w-5xl gap-0 overflow-hidden p-0" aria-describedby={undefined}>
          <DialogTitle className="sr-only">{opened?.page_name || "Anuncio"}</DialogTitle>
          {opened && (
            <AdDetail ad={opened} thumbUrl={opened.thumb_path ? thumbs?.[opened.thumb_path] : undefined}
              allTags={tags.map((t) => t.tag)} onClose={() => setOpenId(null)} />
          )}
        </DialogContent>
      </Dialog>

      <KeysDialog open={keysOpen} onOpenChange={setKeysOpen} />
    </div>
  );
};

export default CrmVisualAds;
