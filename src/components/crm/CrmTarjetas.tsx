// Tarjetas (solo superadmin en su cuenta principal): las tarjetas que los clientes dejan en /tarjeta para que las agregues a sus cuentas
// publicitarias. La lista solo muestra marca, últimos 4 y quién la envió; los datos completos se piden a la Edge Function card-vault (descifra
// solo para ti), se ven unos segundos y se copian campo por campo. «Ya la agregué» borra los datos cifrados; si nadie la marca, se borran solos.
import { useEffect, useMemo, useState } from "react";
import { CreditCard, Copy, Eye, EyeOff, Link2, Loader2, MessageCircle, UserRound } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import { useCardMutations, useCardSubmissions, type CardSecret, type CardSubmission } from "@/hooks/useCardSubmissions";
import { BRAND_LABEL, CARD_RETENTION_DAYS, cardDaysLeft, cardState, formatCardNumber, onlyDigits, type CardState } from "@/lib/cardForm";

/** Segundos que los datos descifrados siguen a la vista antes de ocultarse solos. */
const REVEAL_SECONDS = 60;

const brandName = (b: CardSubmission["brand"]) => BRAND_LABEL[b] || "Tarjeta";
const when = (iso: string) => new Date(iso).toLocaleString("es", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });

const copy = async (text: string, label: string) => {
  try { await navigator.clipboard.writeText(text); toast.success(`${label} copiado`); } catch { toast.error("No se pudo copiar"); }
};

const STATE_STYLE: Record<CardState, { label: string; cls: string }> = {
  pending: { label: "Pendiente", cls: "bg-amber-500/10 text-amber-700 dark:text-amber-400 border-amber-500/30" },
  added:   { label: "Agregada",  cls: "bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border-emerald-500/30" },
  expired: { label: "Borrada",   cls: "bg-secondary text-muted-foreground border-transparent" },
};

const StatePill = ({ state }: { state: CardState }) => (
  <span className={cn("inline-flex h-7 items-center rounded-full border px-3 text-xs font-semibold shrink-0", STATE_STYLE[state].cls)}>
    {STATE_STYLE[state].label}
  </span>
);

const FilterChip = ({ active, label, count, onClick }: { active: boolean; label: string; count: number; onClick: () => void }) => (
  <button type="button" role="radio" aria-checked={active} onClick={onClick}
    className={cn("h-9 px-3.5 rounded-full border text-sm font-medium whitespace-nowrap transition-colors flex items-center gap-2 shrink-0",
      active ? "bg-foreground text-background border-foreground" : "bg-card text-muted-foreground hover:text-foreground hover:bg-secondary")}>
    {label}
    <span className={cn("text-xs tabular-nums", active ? "text-background/70" : "text-muted-foreground/70")}>{count}</span>
  </button>
);

/** Un dato de la tarjeta con su botón de copiar. */
const SecretRow = ({ label, value, shown }: { label: string; value: string; shown?: string }) => (
  <li className="flex items-center justify-between gap-3 px-4 py-3">
    <div className="min-w-0">
      <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground/70">{label}</p>
      <p className="mt-0.5 font-mono text-base tabular-nums break-all">{shown ?? value}</p>
    </div>
    <Button type="button" variant="ghost" size="icon" className="shrink-0" aria-label={`Copiar ${label}`} onClick={() => copy(value, label)}>
      <Copy size={15} />
    </Button>
  </li>
);

// ─── Diálogo de una tarjeta ───────────────────────────────────────────────────

const CardDialog = ({ card, onClose, onOpenContact }: { card: CardSubmission; onClose: () => void; onOpenContact?: (contactId: string) => void }) => {
  const { reveal, markAdded, remove } = useCardMutations();
  // Los datos descifrados viven solo aquí: al cerrar el diálogo (o a los 60 s) desaparecen de la memoria.
  const [shown, setShown] = useState<{ data: CardSecret; until: number } | null>(null);
  const secret = shown?.data ?? null;
  const setSecret = (data: CardSecret | null) => setShown(data ? { data, until: Date.now() + REVEAL_SECONDS * 1000 } : null);
  const [left, setLeft] = useState(REVEAL_SECONDS);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const state = cardState(card);

  // Cuenta regresiva hasta la hora fija de expiración; al llegar a cero, los datos se ocultan.
  useEffect(() => {
    if (!shown) return;
    const tick = () => {
      const s = Math.ceil((shown.until - Date.now()) / 1000);
      if (s <= 0) setShown(null); else setLeft(s);
    };
    tick();
    const t = setInterval(tick, 1000);
    return () => clearInterval(t);
  }, [shown]);

  const show = async () => {
    try { setSecret(await reveal.mutateAsync(card.id)); } catch (e) { toast.error(e instanceof Error ? e.message : "No se pudo abrir"); }
  };
  const added = async () => {
    try { await markAdded.mutateAsync(card.id); setSecret(null); toast.success("Datos borrados"); onClose(); } catch { toast.error("No se pudo guardar"); }
  };
  const del = async () => {
    try { await remove.mutateAsync(card.id); onClose(); } catch { toast.error("No se pudo eliminar"); }
  };

  const wa = onlyDigits(card.contact);
  const days = cardDaysLeft(card.created_at);

  return (
    <DialogContent className="sm:max-w-md max-h-[90vh] overflow-y-auto" aria-describedby={undefined}>
      <DialogHeader>
        <DialogTitle className="flex items-center gap-2.5">
          <span className="truncate">{card.client_name}</span>
          <StatePill state={state} />
        </DialogTitle>
      </DialogHeader>

      <div className="space-y-4">
        <div className="text-sm space-y-1">
          <p className="font-medium">{card.business}</p>
          <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-muted-foreground">
            <span className="tabular-nums">{brandName(card.brand)} •••• {card.last4}</span>
            {wa.length >= 7 && (
              <a href={`https://wa.me/${wa}`} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-emerald-600 hover:underline">
                <MessageCircle size={13} /> {card.contact}
              </a>
            )}
          </p>
          <p className="text-xs text-muted-foreground">Recibida {when(card.created_at)}</p>
          {card.contact_id && onOpenContact && (
            <Button type="button" variant="outline" size="sm" className="mt-1 gap-1.5" onClick={() => { onClose(); onOpenContact(card.contact_id!); }}>
              <UserRound size={14} /> Ver contacto
            </Button>
          )}
        </div>

        {state === "pending" && !secret && (
          <>
            <Button type="button" className="w-full h-12 gap-2" onClick={show} disabled={reveal.isPending}>
              {reveal.isPending ? <Loader2 size={16} className="animate-spin" /> : <Eye size={16} />} Ver datos de la tarjeta
            </Button>
            <p className="text-center text-xs text-muted-foreground">
              Se borra sola {days === 0 ? "hoy" : `en ${days} ${days === 1 ? "día" : "días"}`}
            </p>
          </>
        )}

        {secret && (
          <div className="space-y-2">
            <ul className="divide-y rounded-xl border bg-secondary/30">
              <SecretRow label="Nombre" value={secret.holder} />
              <SecretRow label="Número" value={secret.number} shown={formatCardNumber(secret.number)} />
              <SecretRow label="Vencimiento" value={`${String(secret.exp_month).padStart(2, "0")}/${String(secret.exp_year).slice(-2)}`} />
              <SecretRow label="CVV" value={secret.cvv} />
              <SecretRow label="ZIP" value={secret.zip} />
            </ul>
            <button type="button" onClick={() => setSecret(null)}
              className="mx-auto flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground">
              <EyeOff size={13} /> Ocultar · se oculta sola en {Math.max(left, 0)} s
            </button>
          </div>
        )}

        {state !== "pending" && (
          <p className="rounded-xl bg-secondary/60 px-4 py-3 text-center text-sm text-muted-foreground">
            {state === "added" ? "Ya la agregaste: los datos se borraron." : `Nadie la marcó en ${CARD_RETENTION_DAYS} días: los datos se borraron solos.`}
          </p>
        )}

        <div className="flex items-center justify-between gap-2 pt-1">
          <Button type="button" variant="ghost" className="text-destructive hover:text-destructive"
            onClick={() => (confirmDelete ? del() : setConfirmDelete(true))}>
            {confirmDelete ? "¿Seguro? Toca otra vez" : "Eliminar"}
          </Button>
          {state === "pending" && (
            <Button type="button" onClick={added} disabled={markAdded.isPending}>
              {markAdded.isPending && <Loader2 size={14} className="animate-spin mr-2" />}Ya la agregué
            </Button>
          )}
        </div>
      </div>
    </DialogContent>
  );
};

// ─── Pantalla ─────────────────────────────────────────────────────────────────

type Filter = "pending" | "added" | "all";

const CrmTarjetas = ({ onNavigateToContact }: { onNavigateToContact?: (contactId: string) => void }) => {
  const { data: cards = [], isLoading } = useCardSubmissions();
  const [filter, setFilter] = useState<Filter>("pending");
  const [openId, setOpenId] = useState<string | null>(null);

  const counts = useMemo(() => {
    const c = { pending: 0, added: 0, all: cards.length };
    for (const card of cards) if (cardState(card) === "pending") c.pending += 1; else c.added += 1;
    return c;
  }, [cards]);
  const visible = cards.filter((c) => filter === "all" || (filter === "pending") === (cardState(c) === "pending"));
  const open = cards.find((c) => c.id === openId) ?? null;

  const copyLink = () => copy(`${window.location.origin}/tarjeta`, "Link");

  return (
    <div className="space-y-5 max-w-3xl">
      <div className="flex items-center justify-between gap-3">
        <h1 className="text-xl font-semibold">Tarjetas</h1>
        <Button variant="outline" className="gap-1.5" onClick={copyLink}><Link2 size={15} /> Copiar link</Button>
      </div>

      {isLoading ? (
        <div className="flex justify-center py-16"><Loader2 size={18} className="animate-spin text-muted-foreground" /></div>
      ) : cards.length === 0 ? (
        <div className="rounded-2xl border border-dashed py-16 px-6 flex flex-col items-center gap-3 text-center">
          <CreditCard size={28} className="text-muted-foreground/60" />
          <p className="text-sm text-muted-foreground max-w-xs">Aquí aparecen las tarjetas que tus clientes dejen en el link.</p>
          <Button onClick={copyLink} className="gap-1.5"><Link2 size={15} /> Copiar link</Button>
        </div>
      ) : (
        <>
          <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Filtrar tarjetas">
            <FilterChip active={filter === "pending"} label="Pendientes" count={counts.pending} onClick={() => setFilter("pending")} />
            <FilterChip active={filter === "added"} label="Agregadas" count={counts.added} onClick={() => setFilter("added")} />
            <FilterChip active={filter === "all"} label="Todas" count={counts.all} onClick={() => setFilter("all")} />
          </div>

          {visible.length === 0 ? (
            <p className="py-10 text-center text-sm text-muted-foreground">Nada por aquí</p>
          ) : (
            <ul className="divide-y rounded-2xl border bg-card overflow-hidden">
              {visible.map((c) => (
                <li key={c.id}>
                  <button type="button" onClick={() => setOpenId(c.id)} aria-label={`Abrir tarjeta de ${c.client_name}`}
                    className="flex w-full items-center gap-3 px-4 py-3.5 text-left hover:bg-secondary/40 transition-colors">
                    <span aria-hidden className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border bg-background text-muted-foreground">
                      <CreditCard size={18} />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-semibold">
                        {c.client_name}<span className="font-normal text-muted-foreground"> · {c.business}</span>
                      </span>
                      <span className="block truncate text-xs text-muted-foreground tabular-nums">
                        {brandName(c.brand)} •••• {c.last4} · {when(c.created_at)}
                      </span>
                    </span>
                    <StatePill state={cardState(c)} />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </>
      )}

      <Dialog open={!!open} onOpenChange={(o) => { if (!o) setOpenId(null); }}>
        {open && <CardDialog key={open.id} card={open} onClose={() => setOpenId(null)} onOpenContact={onNavigateToContact} />}
      </Dialog>
    </div>
  );
};

export default CrmTarjetas;
