import { useState } from "react";
import { Hourglass, Loader2, Pencil } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useSaasAccess, useUpdateServiceTime } from "@/hooks/useCrmData";
import { addMonthsIso, monthsBetween, serviceLabel, serviceRange, serviceTime, todayIso, urgency } from "@/lib/serviceTime";
import { SERVICE_BAR, SERVICE_TEXT } from "@/components/crm/serviceTimeStyles";

/** Duraciones que se ofrecen de un toque. */
const DURATION_MONTHS = [1, 2, 3, 6, 12];

const chip = (active: boolean) =>
  `h-8 px-3 rounded-full border text-xs font-semibold transition-colors disabled:opacity-50 ${active ? "bg-foreground text-background border-foreground" : "text-muted-foreground hover:bg-secondary"}`;

/**
 * Tiempo de servicio del cliente: desde cuándo se le da el servicio y cuánto dura. Solo con SaaS activo y solo el superadmin.
 * Es independiente del acceso SaaS (su cuenta): estas fechas alimentan la tarjeta «Tiempo de servicio» del Inicio.
 */
const ContactServiceTime = ({ contactId, contactName, canEdit }: { contactId: string; contactName: string; canEdit: boolean }) => {
  const { data: access } = useSaasAccess(contactId);
  const save = useUpdateServiceTime();

  const [open, setOpen]       = useState(false);
  const [startsAt, setStartsAt] = useState("");
  const [endsAt, setEndsAt]     = useState("");
  const [confirmClear, setConfirmClear] = useState(false);

  if (!access || access.status !== "active") return null;

  const hasData = !!(access.service_starts_at || access.service_ends_at);
  const time = serviceTime(access.service_starts_at, access.service_ends_at);
  const level = urgency(time);
  const range = serviceRange(access.service_starts_at, access.service_ends_at);
  const fraction = time.state === "running" ? time.fraction : time.state === "upcoming" ? 1 : 0;

  const openDialog = () => {
    setStartsAt(access.service_starts_at ?? todayIso());
    setEndsAt(access.service_ends_at ?? "");
    setConfirmClear(false);
    setOpen(true);
  };

  const months = startsAt && endsAt ? monthsBetween(startsAt, endsAt) : null;
  const invalidRange = !!startsAt && !!endsAt && endsAt < startsAt;

  const changeStart = (next: string) => {
    // Si la duración eran meses exactos, se conserva: la fecha final se mueve con el inicio.
    if (months && next) setEndsAt(addMonthsIso(next, months));
    setStartsAt(next);
  };

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    try {
      await save.mutateAsync({ contact_id: contactId, service_starts_at: startsAt || null, service_ends_at: endsAt || null });
      setOpen(false);
    } catch {
      toast.error("No se pudo guardar el tiempo de servicio");
    }
  };

  const clear = async () => {
    try {
      await save.mutateAsync({ contact_id: contactId, service_starts_at: null, service_ends_at: null });
      setOpen(false);
    } catch {
      toast.error("No se pudo quitar el tiempo de servicio");
    }
  };

  return (
    <>
      {hasData ? (
        <div className="rounded-xl border border-border/60 bg-secondary/40 px-3 py-2.5 space-y-2">
          <div className="flex items-center gap-2">
            <Hourglass size={13} className="shrink-0 text-muted-foreground" />
            <span className="text-xs text-muted-foreground flex-1">Servicio</span>
            <span className={`text-xs font-semibold tabular-nums ${time.state === "open" || time.state === "upcoming" ? "text-muted-foreground" : SERVICE_TEXT[level]}`}>
              {serviceLabel(time)}
            </span>
            {canEdit && (
              <button
                onClick={openDialog}
                className="shrink-0 p-1 -mr-1 rounded-md hover:bg-secondary text-muted-foreground hover:text-foreground transition-colors"
                title="Editar tiempo de servicio" aria-label="Editar tiempo de servicio"
              >
                <Pencil size={11} />
              </button>
            )}
          </div>
          {time.state !== "open" && (
            <div
              role="progressbar" aria-label="Tiempo de servicio restante"
              aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(fraction * 100)}
              className="h-1.5 rounded-full bg-secondary overflow-hidden"
            >
              <div className={`h-full rounded-full ${SERVICE_BAR[level]}`} style={{ width: `${fraction * 100}%` }} />
            </div>
          )}
          {range && <p className="text-[10px] text-muted-foreground tabular-nums">{range}</p>}
        </div>
      ) : canEdit ? (
        <button
          onClick={openDialog}
          className="flex min-h-9 w-full items-center justify-center gap-1.5 rounded-xl border border-dashed px-3 py-2 text-xs font-medium text-muted-foreground transition-colors hover:border-primary/40 hover:text-foreground"
        >
          <Hourglass size={13} className="shrink-0" />
          Tiempo de servicio
        </button>
      ) : null}

      <Dialog open={open} onOpenChange={(o) => { if (!o) setOpen(false); }}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>Tiempo de servicio</DialogTitle>
            <p className="text-sm text-muted-foreground">{contactName}</p>
          </DialogHeader>
          <form onSubmit={submit} className="space-y-4">
            <div className="space-y-1.5">
              <label htmlFor="service-start" className="text-xs font-medium text-muted-foreground uppercase tracking-widest">Inició el</label>
              <input
                id="service-start" type="date" value={startsAt} onChange={(e) => changeStart(e.target.value)}
                className="w-full h-10 rounded-xl border bg-background px-3 text-base md:text-sm focus:outline-none focus:ring-2 focus:ring-primary/20"
              />
            </div>
            <div className="space-y-1.5">
              <span className="text-xs font-medium text-muted-foreground uppercase tracking-widest">Duración</span>
              <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label="Duración del servicio">
                {DURATION_MONTHS.map((n) => (
                  <button
                    key={n} type="button" role="radio" aria-checked={months === n} disabled={!startsAt}
                    onClick={() => setEndsAt(addMonthsIso(startsAt, n))}
                    className={chip(months === n)}
                  >
                    {n === 12 ? "1 año" : `${n} ${n === 1 ? "mes" : "meses"}`}
                  </button>
                ))}
              </div>
              <div className="space-y-1 pt-1">
                <label htmlFor="service-end" className="text-[11px] text-muted-foreground">Termina el</label>
                <input
                  id="service-end" type="date" value={endsAt} min={startsAt || undefined} onChange={(e) => setEndsAt(e.target.value)}
                  className="w-full h-10 rounded-xl border bg-background px-3 text-base md:text-sm focus:outline-none focus:ring-2 focus:ring-primary/20"
                />
                {invalidRange && <p className="text-xs text-destructive">La fecha final no puede ser antes del inicio</p>}
              </div>
            </div>
            <DialogFooter className="gap-2 sm:justify-between">
              {hasData ? (
                <Button
                  type="button" variant="ghost" className="text-destructive hover:text-destructive" disabled={save.isPending}
                  // Primer toque pide confirmar; el segundo quita las fechas.
                  onClick={() => (confirmClear ? clear() : setConfirmClear(true))}
                >
                  {confirmClear ? "¿Quitar? Toca otra vez" : "Quitar"}
                </Button>
              ) : <span />}
              <div className="flex gap-2">
                <Button type="button" variant="ghost" onClick={() => setOpen(false)}>Cancelar</Button>
                <Button type="submit" disabled={save.isPending || !startsAt || invalidRange}>
                  {save.isPending && <Loader2 size={14} className="animate-spin mr-2" />}
                  Guardar
                </Button>
              </div>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
};

export default ContactServiceTime;
