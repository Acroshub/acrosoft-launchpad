// Tarjetas de un contacto (solo superadmin): las que el cliente dejó en /tarjeta para que las agregues a sus cuentas publicitarias.
// Viven en la ficha del contacto, no en una pantalla aparte. La lista solo muestra marca, últimos 4 y fecha; los datos completos se piden a la
// Edge Function card-vault (descifra solo para ti), se ven unos segundos y se copian campo por campo. «Ya la agregué» borra los datos cifrados;
// si nadie la marca, se borran solos a los 14 días.
import { useEffect, useMemo, useState } from "react";
import { CreditCard, Copy, Eye, EyeOff, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import { useCardMutations, useCardSubmissions, type CardSecret, type CardSubmission } from "@/hooks/useCardSubmissions";
import { BRAND_LABEL, CARD_RETENTION_DAYS, cardDaysLeft, cardState, formatCardNumber, type CardState } from "@/lib/cardForm";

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

const CardDialog = ({ card, onClose }: { card: CardSubmission; onClose: () => void }) => {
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

  const days = cardDaysLeft(card.created_at);

  return (
    <DialogContent className="sm:max-w-md max-h-[90vh] overflow-y-auto" aria-describedby={undefined}>
      <DialogHeader>
        <DialogTitle className="flex items-center gap-2.5">
          <span className="truncate">Tarjeta {brandName(card.brand)} •••• {card.last4}</span>
          <StatePill state={state} />
        </DialogTitle>
      </DialogHeader>

      <div className="space-y-4">
        <p className="text-sm text-muted-foreground">
          <span className="tabular-nums">{brandName(card.brand)} •••• {card.last4}</span> · Recibida {when(card.created_at)}
        </p>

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

// ─── Sección de la ficha ──────────────────────────────────────────────────────

/** Solo aparece si el contacto dejó alguna tarjeta. */
const ContactCards = ({ contactId }: { contactId: string }) => {
  const { data: all = [] } = useCardSubmissions();
  const [openId, setOpenId] = useState<string | null>(null);
  const cards = useMemo(() => all.filter((c) => c.contact_id === contactId), [all, contactId]);
  const open = cards.find((c) => c.id === openId) ?? null;

  if (cards.length === 0) return null;

  return (
    <div>
      <p className="text-[10px] uppercase tracking-widest text-muted-foreground/60 font-medium mb-2">Tarjetas</p>
      <ul className="border rounded-xl overflow-hidden divide-y">
        {cards.map((c) => (
          <li key={c.id}>
            <button type="button" onClick={() => setOpenId(c.id)} aria-label={`Abrir tarjeta ${brandName(c.brand)} terminada en ${c.last4}`}
              className="flex w-full items-center gap-2.5 px-3 py-2.5 text-left hover:bg-secondary/40 transition-colors">
              <CreditCard size={14} className="shrink-0 text-muted-foreground" aria-hidden />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-xs font-semibold tabular-nums">{brandName(c.brand)} •••• {c.last4}</span>
                <span className="block truncate text-[10px] text-muted-foreground">{when(c.created_at)}</span>
              </span>
              <StatePill state={cardState(c)} />
            </button>
          </li>
        ))}
      </ul>

      <Dialog open={!!open} onOpenChange={(o) => { if (!o) setOpenId(null); }}>
        {open && <CardDialog key={open.id} card={open} onClose={() => setOpenId(null)} />}
      </Dialog>
    </div>
  );
};

export default ContactCards;
