import { useMemo, useState } from "react";
import { Bell, BellRing, Check, AlertTriangle, X, Plus } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import { usePushReminders, useCreatePushReminder, useDeletePushReminder } from "@/hooks/useCrmData";
import type { CrmPushReminder } from "@/lib/supabase";

/** Valor para un <input type="datetime-local"> (hora local del dispositivo) */
const toLocalInput = (d: Date) => {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
};

const formatWhen = (iso: string) =>
  new Date(iso).toLocaleString("es", { weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });

/** Atajos para programar rápido */
const PRESETS: { label: string; at: () => Date }[] = [
  { label: "En 1 hora", at: () => new Date(Date.now() + 3_600_000) },
  { label: "Hoy 6 PM", at: () => { const d = new Date(); d.setHours(18, 0, 0, 0); return d; } },
  { label: "Mañana 9 AM", at: () => { const d = new Date(); d.setDate(d.getDate() + 1); d.setHours(9, 0, 0, 0); return d; } },
  { label: "En 1 semana", at: () => { const d = new Date(); d.setDate(d.getDate() + 7); d.setHours(9, 0, 0, 0); return d; } },
];

/** Cuántos recordatorios pendientes tiene una tarea o un contacto (para el contador de la campana). */
export const usePendingReminderCount = (target: { taskId?: string; contactId?: string }) => {
  const { data = [] } = usePushReminders();
  return useMemo(
    () => data.filter((r) => r.status === "pending" && (target.taskId ? r.task_id === target.taskId : r.contact_id === target.contactId)).length,
    [data, target.taskId, target.contactId],
  );
};

/**
 * Recordatorios push programados de un contacto o de una tarea. Solo el superadmin.
 * `label` es el nombre que va en el título de la notificación.
 */
const PushReminders = ({ contactId, taskId, label, bare = false }: {
  contactId?: string; taskId?: string; label: string;
  /** Sin título de sección (cuando ya va dentro de un diálogo con el suyo) */
  bare?: boolean;
}) => {
  const { data: all = [] } = usePushReminders();
  const create = useCreatePushReminder();
  const remove = useDeletePushReminder();

  const mine = useMemo(
    () => all.filter((r) => (taskId ? r.task_id === taskId : r.contact_id === contactId)),
    [all, taskId, contactId],
  );
  const pending = mine.filter((r) => r.status === "pending");
  const done    = mine.filter((r) => r.status !== "pending").sort((a, b) => b.remind_at.localeCompare(a.remind_at));

  const [adding, setAdding]   = useState(false);
  const [when, setWhen]       = useState("");
  const [message, setMessage] = useState("");

  const open = () => { setWhen(toLocalInput(PRESETS[0].at())); setMessage(""); setAdding(true); };

  const handleSave = () => {
    const at = new Date(when);
    if (!when || isNaN(at.getTime())) { toast.error("Elige la fecha y la hora"); return; }
    if (at.getTime() <= Date.now()) { toast.error("La hora ya pasó: elige una futura"); return; }
    setAdding(false);
    create
      .mutateAsync({
        id: crypto.randomUUID(), created_at: new Date().toISOString(),
        contact_id: contactId ?? null, task_id: taskId ?? null,
        title: `🔔 ${label}`.slice(0, 80), message: message.trim(), remind_at: at.toISOString(),
      })
      .then(() => toast.success("Recordatorio programado"))
      .catch(() => toast.error("No se pudo programar el recordatorio"));
  };

  const handleDelete = (r: CrmPushReminder) =>
    remove.mutateAsync({ id: r.id }).catch(() => toast.error("No se pudo eliminar el recordatorio"));

  return (
    <div>
      {!bare && (
        <p className="text-[10px] uppercase tracking-widest text-muted-foreground/60 font-medium mb-2 flex items-center gap-1.5">
          <BellRing size={10} /> Recordatorios
        </p>
      )}

      <div className="space-y-2">
        {pending.map((r) => (
          <div key={r.id} className="flex items-start gap-2.5 border rounded-xl px-3 py-2.5 bg-card">
            <Bell size={13} className="text-primary mt-0.5 shrink-0" />
            <div className="flex-1 min-w-0">
              <p className="text-xs font-semibold capitalize">{formatWhen(r.remind_at)}</p>
              {r.message && <p className="text-xs text-muted-foreground mt-0.5 break-words">{r.message}</p>}
            </div>
            <button onClick={() => handleDelete(r)} aria-label="Eliminar recordatorio" className="w-6 h-6 flex items-center justify-center rounded-lg text-muted-foreground/50 hover:text-destructive hover:bg-destructive/10 transition-colors shrink-0">
              <X size={12} />
            </button>
          </div>
        ))}

        {done.map((r) => (
          <div key={r.id} className="flex items-start gap-2.5 rounded-xl px-3 py-2 bg-secondary/40">
            {r.status === "sent"
              ? <Check size={13} className="text-emerald-600 mt-0.5 shrink-0" />
              : <AlertTriangle size={13} className="text-destructive mt-0.5 shrink-0" />}
            <div className="flex-1 min-w-0">
              <p className="text-[11px] text-muted-foreground capitalize">
                {r.status === "sent" ? "Enviado" : "No se envió"} · {formatWhen(r.remind_at)}
              </p>
              {r.message && <p className="text-xs text-muted-foreground/80 mt-0.5 break-words">{r.message}</p>}
              {r.status === "failed" && r.error && <p className="text-[11px] text-destructive mt-0.5">{r.error}</p>}
            </div>
            <button onClick={() => handleDelete(r)} aria-label="Quitar del historial" className="w-6 h-6 flex items-center justify-center rounded-lg text-muted-foreground/40 hover:text-destructive hover:bg-destructive/10 transition-colors shrink-0">
              <X size={12} />
            </button>
          </div>
        ))}

        {adding ? (
          <div className="border rounded-xl p-3 space-y-2.5 bg-card animate-in fade-in zoom-in-95">
            <div className="flex flex-wrap gap-1.5">
              {PRESETS.map((p) => (
                <button key={p.label} type="button" onClick={() => setWhen(toLocalInput(p.at()))}
                  className="text-[10px] font-semibold px-2.5 py-1 rounded-full bg-secondary hover:bg-primary hover:text-primary-foreground transition-all active:scale-95">
                  {p.label}
                </button>
              ))}
            </div>
            <Input type="datetime-local" value={when} onChange={(e) => setWhen(e.target.value)} className="h-9 text-base md:text-sm" />
            <Input
              autoFocus placeholder="¿Qué te recordamos? (opcional)" value={message} maxLength={200}
              onChange={(e) => setMessage(e.target.value)}
              onKeyDown={(e) => { if (e.key === "Enter") handleSave(); if (e.key === "Escape") setAdding(false); }}
              className="h-9 text-base md:text-sm"
            />
            <div className="flex gap-2">
              <Button size="sm" className="flex-1 h-9 rounded-xl" onClick={handleSave}>Programar</Button>
              <button onClick={() => setAdding(false)} aria-label="Cancelar" className="h-9 px-3 rounded-xl border text-muted-foreground hover:bg-secondary transition-colors"><X size={13} /></button>
            </div>
          </div>
        ) : (
          <button onClick={open}
            className="w-full flex items-center justify-center gap-1.5 h-9 rounded-xl text-xs font-medium text-muted-foreground hover:text-foreground hover:bg-secondary/50 transition-colors border border-dashed border-border/60 hover:border-border">
            <Plus size={13} /> Añadir recordatorio
          </button>
        )}
      </div>
    </div>
  );
};

export default PushReminders;
