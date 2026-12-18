import { useEffect, useMemo, useState } from "react";
import { Clock, Loader2, Pencil } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { AMERICA_TIMEZONES } from "@/lib/timezones";
import {
  browserTimezone, describeOffset, offsetDiffMinutes, PICKABLE_TIMEZONES, timezoneName, toWallClock, type ContactTimezone,
} from "@/lib/contactTimezone";

/** Hora actual, que se refresca cada 30 s mientras la ficha está abierta. */
const useNow = () => {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 30_000);
    return () => clearInterval(t);
  }, []);
  return now;
};

const formatTimeIn = (date: Date, tz: string) =>
  date.toLocaleTimeString("es", { timeZone: tz, hour: "numeric", minute: "2-digit" });

/** «mañana» / «ayer» cuando allá ya es otro día que aquí. */
const dayHint = (now: Date, tz: string, mine: string): string => {
  const there = toWallClock(now, tz).slice(0, 10);
  const here = toWallClock(now, mine).slice(0, 10);
  return there === here ? "" : there > here ? " (mañana)" : " (ayer)";
};

const selectCls =
  "flex h-10 w-full rounded-md border border-input bg-background px-3 text-base md:text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

/**
 * Fila «Su hora» de la ficha: la hora que es ahora donde está el contacto, de dónde se sacó la zona y cuánto difiere de la tuya.
 * `detected` es la zona deducida (formularios o teléfono), sin contar la elegida a mano; `current` es la que vale (manual o detectada).
 */
const ContactLocalTime = ({ current, detected, canEdit, onSave }: {
  current: ContactTimezone | null;
  detected: ContactTimezone | null;
  canEdit: boolean;
  onSave: (timezone: string | null) => Promise<void>;
}) => {
  const now = useNow();
  const mine = useMemo(browserTimezone, []);
  const [open, setOpen] = useState(false);
  const [choice, setChoice] = useState("");
  const [saving, setSaving] = useState(false);

  if (!current && !canEdit) return null;

  const openDialog = () => { setChoice(current?.source === "manual" ? current.timezone : ""); setOpen(true); };

  const save = async () => {
    setSaving(true);
    try {
      await onSave(choice || null);
      setOpen(false);
    } catch {
      toast.error("No se pudo guardar la zona horaria");
    } finally {
      setSaving(false);
    }
  };

  const detail = current
    ? [
        current.source === "manual" ? timezoneName(current.timezone) : current.place,
        describeOffset(offsetDiffMinutes(current.timezone, mine, now)),
      ].filter(Boolean).join(" · ")
    : "";

  const options = [...PICKABLE_TIMEZONES, ...AMERICA_TIMEZONES.filter((tz) => !PICKABLE_TIMEZONES.includes(tz))];

  return (
    <div className="rounded-xl border border-border/60 bg-secondary/40 px-3 py-2 flex items-center gap-2">
      <Clock size={13} className="shrink-0 text-muted-foreground" />
      <span className="text-xs text-muted-foreground shrink-0">Su hora</span>
      <div className="flex-1 min-w-0 text-right">
        {current ? (
          <>
            <p className="text-xs font-semibold tabular-nums">
              {formatTimeIn(now, current.timezone)}{dayHint(now, current.timezone, mine)}
              {current.unsure && <span className="ml-1.5 font-medium text-amber-600" title="El estado o país tiene varias zonas">¿Confirmar?</span>}
            </p>
            <p className="text-[10px] text-muted-foreground truncate" title={`${current.timezone} · ${detail}`}>{detail}</p>
          </>
        ) : (
          <p className="text-xs text-muted-foreground/40">Sin ciudad</p>
        )}
      </div>
      {canEdit && (
        <button
          onClick={openDialog}
          className="shrink-0 p-1 rounded-md hover:bg-secondary text-muted-foreground hover:text-foreground transition-colors"
          title="Elegir zona horaria"
          aria-label="Elegir zona horaria"
        >
          <Pencil size={11} />
        </button>
      )}

      <Dialog open={open} onOpenChange={(o) => { if (!o) setOpen(false); }}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Zona horaria</DialogTitle>
          </DialogHeader>
          <select value={choice} onChange={(e) => setChoice(e.target.value)} className={selectCls} aria-label="Zona horaria">
            <option value="">
              {detected ? `Automática: ${timezoneName(detected.timezone)} (${detected.place})` : "Automática (sin ciudad detectada)"}
            </option>
            {options.map((tz) => (
              <option key={tz} value={tz}>{timezoneName(tz)} · {formatTimeIn(now, tz)}</option>
            ))}
          </select>
          <DialogFooter className="gap-2">
            <Button type="button" variant="ghost" onClick={() => setOpen(false)}>Cancelar</Button>
            <Button onClick={save} disabled={saving}>
              {saving && <Loader2 size={14} className="animate-spin mr-2" />}
              Guardar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
};

export default ContactLocalTime;
