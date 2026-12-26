import { useState } from "react";
import { Check, Loader2, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import DeleteConfirmDialog from "@/components/shared/DeleteConfirmDialog";
import { useDeleteOptimization, useOptimizations, useRegisterOptimization } from "@/hooks/useCrmData";
import { addDaysIso, FOLLOW_UP_DAYS, lastOptimization, nextOptimization } from "@/lib/optimization";
import { daysBetween, formatDay, todayIso } from "@/lib/serviceTime";

/**
 * Días de optimización de un cliente (solo superadmin, en «Tiempo de servicio» del Inicio): última, siguiente y el botón para
 * registrar una. Al registrar se puede pedir un push a los 3 y/o a los 7 días (a la hora elegida, la de este dispositivo).
 */
const ClientOptimization = ({ contactId, business }: { contactId: string; business: string }) => {
  const { data: all = [], isLoading, isError } = useOptimizations();
  const register = useRegisterOptimization();
  const remove = useDeleteOptimization();

  const today = todayIso();
  const last = lastOptimization(all, contactId);
  const next = nextOptimization(last, today);

  const [open, setOpen] = useState(false);
  const [doneOn, setDoneOn] = useState(today);
  const [days, setDays] = useState<number[]>([]);
  const [time, setTime] = useState("09:00");
  const [confirmDelete, setConfirmDelete] = useState(false);

  /** El instante del push; null si falta un dato o ya pasó (se enviaría de inmediato). */
  const remindAt = (n: number): Date | null => {
    if (!doneOn || !time) return null;
    const at = new Date(`${addDaysIso(doneOn, n)}T${time}:00`);
    return at.getTime() > Date.now() ? at : null;
  };
  const chosen = FOLLOW_UP_DAYS.filter((n) => days.includes(n) && remindAt(n));

  const openDialog = () => { setDoneOn(todayIso()); setDays([]); setTime("09:00"); setOpen(true); };

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!doneOn || doneOn > today) return;
    register
      .mutateAsync({
        contact_id: contactId, done_on: doneOn, days: chosen,
        reminders: chosen.map((n) => ({
          remind_at: remindAt(n)!.toISOString(),
          title: `🛠️ Optimizar ${business}`.slice(0, 80),
          message: `Revisar y optimizar: ${n} días desde el cambio del ${formatDay(doneOn)}`,
        })),
      })
      .then(() => { setOpen(false); toast.success("Optimización registrada"); })
      .catch(() => toast.error("No se pudo registrar la optimización"));
  };

  const deleteLast = async () => {
    try {
      await remove.mutateAsync({ id: last!.id });
      setConfirmDelete(false);
    } catch {
      toast.error("No se pudo borrar el registro");
    }
  };

  if (isLoading) return <Loader2 size={14} className="animate-spin text-muted-foreground" />;
  if (isError) return <p className="text-xs text-muted-foreground">No se pudieron cargar las optimizaciones</p>;

  // La frase de arriba dice qué toca; la línea de abajo, cuándo se hizo y cuándo se revisa.
  const inDays = next ? Math.abs(daysBetween(today, next.date)) : 0;
  const dayWord = inDays === 1 ? "día" : "días";
  const headline = !last ? "Sin optimizaciones"
    : !next ? "Sin revisión programada"
    : next.state === "today" ? "Revisar hoy"
    : next.state === "upcoming" ? `Revisar en ${inDays} ${dayWord}`
    : `Atrasada ${inDays} ${dayWord}`;
  const tone = next?.state === "overdue" ? "text-destructive" : next?.state === "today" ? "text-primary" : "";
  const steps = last ? [
    { date: last.done_on, label: "Hecha" },
    ...[...last.follow_up_days].sort((a, b) => a - b).map((n) => ({ date: addDaysIso(last.done_on, n), label: `${n} días` })),
  ] : [];

  return (
    <section aria-label="Optimización">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="text-[10px] font-semibold uppercase tracking-widest text-muted-foreground">Optimización</h3>
          <p className={`text-base font-bold leading-snug ${last ? tone : "text-muted-foreground"}`}>{headline}</p>
        </div>
        <button type="button" onClick={openDialog} aria-label="Registrar Día de Optimización"
          className="shrink-0 flex items-center gap-1 h-8 px-3 rounded-full bg-primary/10 text-xs font-semibold text-primary hover:bg-primary/15 transition-colors">
          <Plus size={13} /> Registrar
        </button>
      </div>

      {last && (
          <ol className="flex mt-3" aria-label="Revisiones">
            {steps.map((step, i) => {
              const done = i === 0;
              const isNext = !done && step.date === next?.date;
              const past = !done && step.date < today;
              return (
                <li key={step.label} className="relative flex-1 min-w-0">
                  {i < steps.length - 1 && <span aria-hidden className="absolute left-5 right-0 top-[9px] h-0.5 rounded-full bg-border" />}
                  <span aria-hidden className={`relative flex size-5 items-center justify-center rounded-full border-2 ${
                    done ? "border-primary bg-primary text-primary-foreground"
                    : isNext && next?.state === "overdue" ? "border-destructive bg-card"
                    : isNext ? "border-primary bg-card ring-4 ring-primary/15"
                    : past ? "border-muted-foreground/30 bg-muted" : "border-border bg-card"}`}>
                    {done && <Check size={11} strokeWidth={3} />}
                  </span>
                  <span className={`block mt-1.5 text-xs font-semibold tabular-nums ${isNext ? tone || "text-primary" : ""}`}>{formatDay(step.date)}</span>
                  <span className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
                    {step.label}
                    {done && (
                      <button type="button" onClick={() => setConfirmDelete(true)} aria-label="Borrar última optimización"
                        className="text-muted-foreground/60 hover:text-destructive">
                        <Trash2 size={11} />
                      </button>
                    )}
                  </span>
                </li>
              );
            })}
          </ol>
      )}

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>Día de optimización</DialogTitle>
            <p className="text-sm text-muted-foreground">{business}</p>
          </DialogHeader>
          <form onSubmit={submit} className="space-y-4">
            <div className="space-y-1.5">
              <label htmlFor="optimization-date" className="text-xs font-medium text-muted-foreground uppercase tracking-widest">Se hizo el</label>
              <Input id="optimization-date" type="date" max={today} value={doneOn} onChange={(e) => setDoneOn(e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <span className="text-xs font-medium text-muted-foreground uppercase tracking-widest">Recordarme revisar</span>
              <div className="border rounded-xl divide-y">
                {FOLLOW_UP_DAYS.map((n) => {
                  const available = !!remindAt(n);
                  return (
                    <label key={n} className={`flex items-center justify-between gap-3 px-3 py-2.5 ${available ? "cursor-pointer" : "opacity-50"}`}>
                      <span className="text-sm">
                        En {n} días
                        {doneOn && <span className="text-xs text-muted-foreground"> · {formatDay(addDaysIso(doneOn, n))}</span>}
                      </span>
                      <Switch
                        aria-label={`Recordarme en ${n} días`} disabled={!available} checked={chosen.includes(n)}
                        onCheckedChange={(on) => setDays((d) => (on ? [...d, n] : d.filter((x) => x !== n)))}
                      />
                    </label>
                  );
                })}
              </div>
            </div>
            {chosen.length > 0 && (
              <div className="space-y-1.5">
                <label htmlFor="optimization-time" className="text-xs font-medium text-muted-foreground uppercase tracking-widest">Hora del aviso</label>
                <Input id="optimization-time" type="time" value={time} onChange={(e) => setTime(e.target.value)} />
              </div>
            )}
            <DialogFooter className="gap-2">
              <Button type="button" variant="ghost" onClick={() => setOpen(false)}>Cancelar</Button>
              <Button type="submit" disabled={register.isPending || !doneOn || doneOn > today}>
                {register.isPending && <Loader2 size={14} className="animate-spin mr-2" />}
                Guardar
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <DeleteConfirmDialog
        open={confirmDelete}
        onOpenChange={setConfirmDelete}
        onConfirm={deleteLast}
        isPending={remove.isPending}
        description={`Se eliminará la optimización${last ? ` del ${formatDay(last.done_on)}` : ""} de ${business} y sus recordatorios.`}
      />
    </section>
  );
};

export default ClientOptimization;
