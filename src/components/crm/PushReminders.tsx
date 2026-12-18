import { useMemo, useState } from "react";
import { Bell, BellRing, Check, AlertTriangle, X, Plus, Pencil } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import { usePushReminders, useCreatePushReminder, useUpdatePushReminder, useDeletePushReminder } from "@/hooks/useCrmData";
import type { CrmPushReminder } from "@/lib/supabase";
import { browserTimezone, fromWallClock, offsetDiffMinutes, timezoneName, toWallClock } from "@/lib/contactTimezone";

const formatWhen = (iso: string, tz?: string) =>
  new Date(iso).toLocaleString("es", { timeZone: tz, weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });

const formatTime = (iso: string, tz?: string) =>
  new Date(iso).toLocaleTimeString("es", { timeZone: tz, hour: "numeric", minute: "2-digit" });

/** «2026-12-18» + n días, sin depender de la zona del dispositivo. */
const addDays = (date: string, n: number) => {
  const [y, m, d] = date.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
};
const today = (tz: string) => toWallClock(new Date(), tz).slice(0, 10);

/** Atajos para programar rápido. Devuelven la hora de pared en la zona elegida («Mañana 9 AM» = 9 AM de esa zona). */
const PRESETS: { label: string; wall: (tz: string) => string }[] = [
  { label: "En 1 hora", wall: (tz) => toWallClock(new Date(Date.now() + 3_600_000), tz) },
  { label: "Hoy 6 PM", wall: (tz) => `${today(tz)}T18:00` },
  { label: "Mañana 9 AM", wall: (tz) => `${addDays(today(tz), 1)}T09:00` },
  { label: "En 1 semana", wall: (tz) => `${addDays(today(tz), 7)}T09:00` },
];

/** Cuántos recordatorios pendientes tiene una tarea o un contacto (para el contador de la campana). */
export const usePendingReminderCount = (target: { taskId?: string; contactId?: string }) => {
  const { data = [] } = usePushReminders();
  return useMemo(
    () => data.filter((r) => r.status === "pending" && (target.taskId ? r.task_id === target.taskId : r.contact_id === target.contactId)).length,
    [data, target.taskId, target.contactId],
  );
};

type Mode = "mine" | "contact";
/** null = cerrado; { id: undefined } = nuevo; con id = editando ese recordatorio. */
type Draft = { id?: string };

/**
 * Recordatorios push programados de un contacto o de una tarea. Solo el superadmin.
 * `label` es el nombre que va en el título de la notificación.
 * Con `contactTimezone` (zona del contacto, ver contactTimezone.ts) la hora se puede escribir en la del contacto.
 */
const PushReminders = ({ contactId, taskId, label, bare = false, contactTimezone }: {
  contactId?: string; taskId?: string; label: string;
  /** Sin título de sección (cuando ya va dentro de un diálogo con el suyo) */
  bare?: boolean;
  contactTimezone?: string | null;
}) => {
  const { data: all = [] } = usePushReminders();
  const create = useCreatePushReminder();
  const update = useUpdatePushReminder();
  const remove = useDeletePushReminder();

  const mine = useMemo(browserTimezone, []);
  // Si el contacto está en la misma hora que tú, elegir zona no cambia nada: no se ofrece.
  const theirTz = contactTimezone && offsetDiffMinutes(contactTimezone, mine) !== 0 ? contactTimezone : null;

  const list = useMemo(
    () => all.filter((r) => (taskId ? r.task_id === taskId : r.contact_id === contactId)),
    [all, taskId, contactId],
  );
  const pending = list.filter((r) => r.status === "pending");
  const done    = list.filter((r) => r.status !== "pending").sort((a, b) => b.remind_at.localeCompare(a.remind_at));

  const [draft, setDraft]     = useState<Draft | null>(null);
  const [mode, setMode]       = useState<Mode>("mine");
  const [when, setWhen]       = useState("");
  const [message, setMessage] = useState("");

  const zoneOf = (m: Mode) => (m === "contact" && theirTz ? theirTz : mine);

  const openNew = () => {
    setMode("mine");
    setWhen(PRESETS[0].wall(mine));
    setMessage("");
    setDraft({});
  };

  const openEdit = (r: CrmPushReminder) => {
    const m: Mode = r.timezone && theirTz ? "contact" : "mine";
    setMode(m);
    // Uno ya enviado se reabre con la hora de siempre, pero mañana: así se puede volver a programar de una.
    const at = r.status === "pending" ? new Date(r.remind_at) : new Date(new Date(r.remind_at).getTime() + Math.ceil((Date.now() - new Date(r.remind_at).getTime()) / 86_400_000) * 86_400_000);
    setWhen(toWallClock(at, zoneOf(m)));
    setMessage(r.message);
    setDraft({ id: r.id });
  };

  /** Cambiar de zona conserva el mismo instante: se ve la misma hora escrita en la otra zona. */
  const switchMode = (next: Mode) => {
    if (next === mode) return;
    const at = fromWallClock(when, zoneOf(mode));
    if (at) setWhen(toWallClock(at, zoneOf(next)));
    setMode(next);
  };

  const at = fromWallClock(when, zoneOf(mode));

  const handleSave = () => {
    if (!draft) return;
    if (!at || isNaN(at.getTime())) { toast.error("Elige la fecha y la hora"); return; }
    if (at.getTime() <= Date.now()) { toast.error("La hora ya pasó: elige una futura"); return; }
    const timezone = mode === "contact" && theirTz ? theirTz : null;
    const editingId = draft.id;
    setDraft(null);
    if (editingId) {
      update
        .mutateAsync({ id: editingId, message: message.trim(), remind_at: at.toISOString(), timezone })
        .then(() => toast.success("Recordatorio actualizado"))
        .catch(() => toast.error("No se pudo actualizar el recordatorio"));
      return;
    }
    create
      .mutateAsync({
        id: crypto.randomUUID(), created_at: new Date().toISOString(),
        contact_id: contactId ?? null, task_id: taskId ?? null,
        title: `🔔 ${label}`.slice(0, 80), message: message.trim(), remind_at: at.toISOString(), timezone,
      })
      .then(() => toast.success("Recordatorio programado"))
      .catch(() => toast.error("No se pudo programar el recordatorio"));
  };

  const handleDelete = (r: CrmPushReminder) =>
    remove.mutateAsync({ id: r.id }).catch(() => toast.error("No se pudo eliminar el recordatorio"));

  /** La hora del recordatorio en la zona en que se escribió; si fue en la del contacto, también la tuya. */
  const renderWhen = (r: CrmPushReminder, className: string) => {
    const theirs = r.timezone && r.timezone !== mine && offsetDiffMinutes(r.timezone, mine, new Date(r.remind_at)) !== 0 ? r.timezone : null;
    return (
      <p className={className}>
        <span className="capitalize">{formatWhen(r.remind_at, theirs ?? undefined)}</span>
        {theirs && <span className="font-normal text-muted-foreground"> · su hora ({formatTime(r.remind_at)} tú)</span>}
      </p>
    );
  };

  const editor = (
    <div className="border rounded-xl p-3 space-y-2.5 bg-card animate-in fade-in zoom-in-95">
      {theirTz && (
        <div className="grid grid-cols-2 gap-1 p-0.5 rounded-lg bg-secondary" role="radiogroup" aria-label="Zona de la hora">
          {(["mine", "contact"] as const).map((m) => (
            <button
              key={m} type="button" role="radio" aria-checked={mode === m} onClick={() => switchMode(m)}
              className={`h-7 rounded-md text-[11px] font-semibold transition-colors truncate px-2 ${mode === m ? "bg-background shadow-sm text-foreground" : "text-muted-foreground hover:text-foreground"}`}
            >
              {m === "mine" ? "Mi hora" : `Su hora · ${timezoneName(theirTz)}`}
            </button>
          ))}
        </div>
      )}
      <div className="flex flex-wrap gap-1.5">
        {PRESETS.map((p) => (
          <button key={p.label} type="button" onClick={() => setWhen(p.wall(zoneOf(mode)))}
            className="text-[10px] font-semibold px-2.5 py-1 rounded-full bg-secondary hover:bg-primary hover:text-primary-foreground transition-all active:scale-95">
            {p.label}
          </button>
        ))}
      </div>
      <div>
        <Input type="datetime-local" value={when} onChange={(e) => setWhen(e.target.value)} className="h-9 text-base md:text-sm" aria-label="Fecha y hora" />
        {theirTz && at && !isNaN(at.getTime()) && (
          <p className="text-[10px] text-muted-foreground mt-1 capitalize">
            {mode === "contact" ? `Tu hora: ${formatWhen(at.toISOString())}` : `Su hora: ${formatWhen(at.toISOString(), theirTz)}`}
          </p>
        )}
      </div>
      <Input
        autoFocus placeholder="¿Qué te recordamos? (opcional)" value={message} maxLength={200}
        onChange={(e) => setMessage(e.target.value)}
        onKeyDown={(e) => { if (e.key === "Enter") handleSave(); if (e.key === "Escape") setDraft(null); }}
        className="h-9 text-base md:text-sm"
      />
      <div className="flex gap-2">
        <Button size="sm" className="flex-1 h-9 rounded-xl" onClick={handleSave}>{draft?.id ? "Guardar" : "Programar"}</Button>
        <button onClick={() => setDraft(null)} aria-label="Cancelar" className="h-9 px-3 rounded-xl border text-muted-foreground hover:bg-secondary transition-colors"><X size={13} /></button>
      </div>
    </div>
  );

  const iconBtn = "w-6 h-6 flex items-center justify-center rounded-lg transition-colors shrink-0";

  return (
    <div>
      {!bare && (
        <p className="text-[10px] uppercase tracking-widest text-muted-foreground/60 font-medium mb-2 flex items-center gap-1.5">
          <BellRing size={10} /> Recordatorios
        </p>
      )}

      <div className="space-y-2">
        {pending.map((r) => draft?.id === r.id ? <div key={r.id}>{editor}</div> : (
          <div key={r.id} className="flex items-start gap-2.5 border rounded-xl px-3 py-2.5 bg-card">
            <Bell size={13} className="text-primary mt-0.5 shrink-0" />
            <div className="flex-1 min-w-0">
              {renderWhen(r, "text-xs font-semibold")}
              {r.message && <p className="text-xs text-muted-foreground mt-0.5 break-words">{r.message}</p>}
            </div>
            <button onClick={() => openEdit(r)} aria-label="Editar recordatorio" className={`${iconBtn} text-muted-foreground/50 hover:text-foreground hover:bg-secondary`}>
              <Pencil size={11} />
            </button>
            <button onClick={() => handleDelete(r)} aria-label="Eliminar recordatorio" className={`${iconBtn} text-muted-foreground/50 hover:text-destructive hover:bg-destructive/10`}>
              <X size={12} />
            </button>
          </div>
        ))}

        {done.map((r) => draft?.id === r.id ? <div key={r.id}>{editor}</div> : (
          <div key={r.id} className="flex items-start gap-2.5 rounded-xl px-3 py-2 bg-secondary/40">
            {r.status === "sent"
              ? <Check size={13} className="text-emerald-600 mt-0.5 shrink-0" />
              : <AlertTriangle size={13} className="text-destructive mt-0.5 shrink-0" />}
            <div className="flex-1 min-w-0 text-[11px] text-muted-foreground">
              <span>{r.status === "sent" ? "Enviado" : "No se envió"} · </span>
              {renderWhen(r, "inline")}
              {r.message && <p className="text-xs text-muted-foreground/80 mt-0.5 break-words">{r.message}</p>}
              {r.status === "failed" && r.error && <p className="text-[11px] text-destructive mt-0.5">{r.error}</p>}
            </div>
            <button onClick={() => openEdit(r)} aria-label="Editar y volver a programar" className={`${iconBtn} text-muted-foreground/40 hover:text-foreground hover:bg-secondary`}>
              <Pencil size={11} />
            </button>
            <button onClick={() => handleDelete(r)} aria-label="Quitar del historial" className={`${iconBtn} text-muted-foreground/40 hover:text-destructive hover:bg-destructive/10`}>
              <X size={12} />
            </button>
          </div>
        ))}

        {draft && !draft.id ? editor : (
          <button onClick={openNew}
            className="w-full flex items-center justify-center gap-1.5 h-9 rounded-xl text-xs font-medium text-muted-foreground hover:text-foreground hover:bg-secondary/50 transition-colors border border-dashed border-border/60 hover:border-border">
            <Plus size={13} /> Añadir recordatorio
          </button>
        )}
      </div>
    </div>
  );
};

export default PushReminders;
