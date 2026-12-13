import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, ArrowLeft, Check, CloudOff, Flag, Loader2, Pause, Pencil, Plus, Rocket, RotateCcw, Undo2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import DeleteConfirmDialog from "@/components/shared/DeleteConfirmDialog";
import { cn } from "@/lib/utils";
import { useForms, useCalendars, useBusinessProfile } from "@/hooks/useCrmData";
import { useAccount } from "@/hooks/accountContext";
import { saveAutomation, useAdminWaTemplates, useAutomation } from "@/hooks/useAutomations";
import {
  DEFAULT_TZ, defaultTriggerConfig, exampleVars, stepAt, triggerDef, validateAutomation,
  type Step, type StepPath, type Trigger, type TriggerType,
} from "../../../../supabase/functions/_shared/automation-core";
import { insertStep, nestedCount, newId, newStep, removeStep, updateStep, type ListPath } from "@/lib/automationTree";
import { GROUP_ICON, STEP_META, TRIGGER_ICON, stepSummary, triggerSummary, availableVars, type LabelCtx } from "./automationLabels";
import { PanelShell, StepEditor, TriggerPicker, TriggerSettings } from "./StepPanel";

interface Draft {
  name: string;
  triggers: Trigger[];
  steps: Step[];
}

type Selection = { kind: "add_trigger" } | { kind: "trigger"; id: string } | { kind: "step"; path: StepPath } | null;

type SaveState = "saved" | "saving" | "error";

/** Cuántos cambios se pueden deshacer con «Atrás». */
const HISTORY_LIMIT = 5;
/** Cambios seguidos con menos de esta pausa (escribir un texto) cuentan como uno solo. */
const HISTORY_GAP_MS = 1000;
const AUTOSAVE_MS = 800;

const samePath = (a: StepPath, b: StepPath) => a.length === b.length && a.every((x, i) => x === b[i]);

/** Lo que se publica (el nombre se guarda aparte, directo). */
const contentJson = (d: { triggers: Trigger[]; steps: Step[] }) => JSON.stringify({ triggers: d.triggers, steps: d.steps });

const isTyping = (el: EventTarget | null) =>
  el instanceof HTMLElement && (el.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(el.tagName));

// ─── Piezas del lienzo ───────────────────────────────────────────────────────────────────────────

const Line = ({ className }: { className?: string }) => <div className={cn("w-px h-5 bg-border", className)} />;

const ADD_OPTIONS: { group: string; items: { type: Step["type"]; disabled?: boolean; note?: string }[] }[] = [
  { group: "Comunicación", items: [{ type: "push" }, { type: "email" }, { type: "whatsapp" }, { type: "sms" }] },
  { group: "Lógica", items: [{ type: "wait" }, { type: "condition" }] },
];

const AddStepButton = ({ onAdd }: { onAdd: (type: Step["type"]) => void }) => {
  const [open, setOpen] = useState(false);
  return (
    <div className="flex flex-col items-center">
      <Line />
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <button
            type="button"
            aria-label="Añadir paso"
            className="w-7 h-7 rounded-full border-2 border-dashed border-border bg-background text-muted-foreground hover:border-primary hover:text-primary hover:bg-primary/5 flex items-center justify-center transition-colors"
          >
            <Plus size={14} />
          </button>
        </PopoverTrigger>
        <PopoverContent className="w-60 p-1.5" align="center">
          {ADD_OPTIONS.map((g) => (
            <div key={g.group} className="py-1">
              <p className="px-2 py-1 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">{g.group}</p>
              {g.items.map(({ type, disabled, note }) => {
                const m = STEP_META[type];
                const Icon = m.icon;
                return (
                  <button
                    key={type}
                    type="button"
                    disabled={disabled}
                    onClick={() => { onAdd(type); setOpen(false); }}
                    className="w-full flex items-center gap-2.5 px-2 py-1.5 rounded-lg text-left text-xs hover:bg-secondary disabled:opacity-50 disabled:hover:bg-transparent"
                  >
                    <span className={cn("w-6 h-6 rounded-md flex items-center justify-center", m.tone)}><Icon size={13} /></span>
                    <span className="flex-1 font-medium">{m.label}</span>
                    {note && <span className="text-[10px] text-muted-foreground">{note}</span>}
                  </button>
                );
              })}
            </div>
          ))}
        </PopoverContent>
      </Popover>
      <Line />
    </div>
  );
};

const NodeCard = ({
  icon: Icon, tone, label, summary, selected, invalid, onClick, accent = false,
}: {
  icon: React.ElementType; tone: string; label: string; summary: string;
  selected: boolean; invalid?: boolean; onClick: () => void; accent?: boolean;
}) => (
  <button
    type="button"
    onClick={onClick}
    className={cn(
      "relative w-[260px] text-left rounded-2xl border bg-card px-3.5 py-3 shadow-sm transition-all hover:border-primary/40 hover:shadow-md",
      accent && "border-primary/30",
      selected && "border-primary ring-2 ring-primary/15",
    )}
  >
    <div className="flex items-start gap-2.5">
      <span className={cn("w-8 h-8 rounded-lg flex items-center justify-center shrink-0", tone)}><Icon size={15} /></span>
      <span className="min-w-0 flex-1">
        <span className="block text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">{label}</span>
        <span className="block text-xs font-medium text-foreground line-clamp-2 mt-0.5 break-words">{summary}</span>
      </span>
    </div>
    {invalid && <span className="absolute top-2 right-2 w-2 h-2 rounded-full bg-amber-500" title="Falta completar este paso" />}
  </button>
);

const EndMarker = () => (
  <div className="flex flex-col items-center">
    <div className="flex items-center gap-1 rounded-full border bg-background px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
      <Flag size={10} /> Fin
    </div>
  </div>
);

// ─── Editor ──────────────────────────────────────────────────────────────────────────────────────

const AutomationEditor = ({ id, onBack }: { id: string; onBack: () => void }) => {
  const qc = useQueryClient();
  const { data: automation, isLoading } = useAutomation(id);
  const ctx = useAccount();
  const isMain = ctx?.account.isMain ?? true;
  const { data: forms = [] } = useForms();
  const { data: calendars = [] } = useCalendars();
  const { data: templates = [] } = useAdminWaTemplates();
  const { data: profile } = useBusinessProfile();
  const accountTz = profile?.timezone || DEFAULT_TZ;
  const sampleVars = useMemo(
    () => exampleVars({ accountName: profile?.business_name || ctx?.account.name, accountPhone: profile?.contact_phone, tz: accountTz }),
    [profile?.business_name, profile?.contact_phone, ctx?.account.name, accountTz],
  );

  const [draft, setDraftState] = useState<Draft | null>(null);
  const [selection, setSelection] = useState<Selection>(null);
  const [editingName, setEditingName] = useState(false);
  const [pendingDelete, setPendingDelete] = useState<StepPath | null>(null);
  const [publishing, setPublishing] = useState(false);
  const [saveState, setSaveState] = useState<SaveState>("saved");
  const [historySize, setHistorySize] = useState(0);

  // Lo que usa el autoguardado vive en refs: los temporizadores y el cierre del editor ven siempre lo último.
  const draftRef = useRef<Draft | null>(null);
  const past = useRef<Draft[]>([]);
  const lastChangeAt = useRef(0);
  /** Lo último guardado en la base (nombre + borrador): para no reescribir lo mismo. */
  const savedJson = useRef("");
  /** Lo publicado (lo que ejecuta el motor). */
  const liveJson = useRef("");
  const inflight = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout>>();
  if (automation) liveJson.current = contentJson(automation);

  useEffect(() => {
    if (!automation || draftRef.current) return;
    const content = automation.draft ?? { triggers: automation.triggers, steps: automation.steps };
    const d: Draft = { name: automation.name, triggers: content.triggers ?? [], steps: content.steps ?? [] };
    draftRef.current = d;
    savedJson.current = JSON.stringify(d);
    setDraftState(d);
    if (!d.triggers.length) setSelection({ kind: "add_trigger" });
  }, [automation]);

  // Autoguardado en borrador: espera una pausa corta, guarda y, si mientras tanto hubo más cambios, vuelve a guardar.
  // Lo publicado no se toca hasta pulsar «Publicar».
  const persist = async (): Promise<void> => {
    clearTimeout(timer.current);
    const d = draftRef.current;
    if (!d) return;
    const json = JSON.stringify(d);
    if (json === savedJson.current) { setSaveState("saved"); return; }
    if (inflight.current) return;
    inflight.current = true;
    setSaveState("saving");
    try {
      const content = contentJson(d);
      await saveAutomation(qc, id, {
        name: d.name,
        draft: content === liveJson.current ? null : { triggers: d.triggers, steps: d.steps },
      });
      savedJson.current = json;
    } catch (e) {
      setSaveState("error");
      toast.error("No se pudo guardar", { description: e instanceof Error ? e.message : undefined });
      return;
    } finally {
      inflight.current = false;
    }
    if (JSON.stringify(draftRef.current) !== savedJson.current) scheduleSave();
    else setSaveState("saved");
  };
  const persistRef = useRef(persist);
  persistRef.current = persist;
  const scheduleSave = () => {
    clearTimeout(timer.current);
    timer.current = setTimeout(() => void persistRef.current(), AUTOSAVE_MS);
  };

  // Al cerrar el editor se guarda lo pendiente.
  useEffect(() => () => { clearTimeout(timer.current); void persistRef.current(); }, []);

  const change = (next: Draft) => {
    const prev = draftRef.current;
    const now = Date.now();
    if (prev && now - lastChangeAt.current > HISTORY_GAP_MS) {
      past.current = [...past.current, prev].slice(-HISTORY_LIMIT);
      setHistorySize(past.current.length);
    }
    lastChangeAt.current = now;
    draftRef.current = next;
    setDraftState(next);
    setSaveState("saving");
    scheduleSave();
  };

  const undo = () => {
    const prev = past.current.pop();
    if (!prev) return;
    setHistorySize(past.current.length);
    lastChangeAt.current = 0;
    draftRef.current = prev;
    setDraftState(prev);
    setSaveState("saving");
    scheduleSave();
  };
  const undoRef = useRef(undo);
  undoRef.current = undo;

  // Ctrl/Cmd + Z fuera de los campos de texto (dentro de un campo deshace el texto, como siempre).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && !e.shiftKey && e.key.toLowerCase() === "z" && !isTyping(e.target)) {
        e.preventDefault();
        undoRef.current();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const labelCtx: LabelCtx = useMemo(() => ({
    forms: forms.map((f) => ({ id: f.id, name: f.name })),
    calendars: calendars.map((c) => ({ id: c.id, name: c.name })),
    templates: templates.map((t) => ({ id: t.id, name: t.name })),
  }), [forms, calendars, templates]);

  const vars = useMemo(
    () => (draft ? availableVars(draft.triggers, forms as { id: string; fields: unknown }[]) : []),
    [draft, forms],
  );

  if (isLoading || !draft || !automation) {
    return <div className="flex items-center justify-center p-24"><Loader2 size={22} className="animate-spin text-muted-foreground" /></div>;
  }

  const status = automation.status;
  const problems = validateAutomation(draft);
  const current = () => draftRef.current ?? draft;
  const unpublished = contentJson(draft) !== liveJson.current;

  const waitForSave = async () => {
    clearTimeout(timer.current);
    for (let i = 0; inflight.current && i < 50; i++) await new Promise((r) => setTimeout(r, 100));
  };

  /** Pone en vivo lo del editor y activa la automatización. */
  const publish = async () => {
    const d = current();
    if (problems.length) {
      toast.error("Antes de publicar:", { description: problems.join("\n") });
      return;
    }
    setPublishing(true);
    try {
      await waitForSave();
      await saveAutomation(qc, id, { name: d.name, triggers: d.triggers, steps: d.steps, draft: null, status: "active" });
      liveJson.current = contentJson(d);
      savedJson.current = JSON.stringify(d);
      setSaveState("saved");
      toast.success(status === "active" ? "Cambios publicados" : "Automatización publicada y activa");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "No se pudo publicar");
    } finally {
      setPublishing(false);
    }
  };

  const pause = async () => {
    setPublishing(true);
    try {
      await saveAutomation(qc, id, { status: "paused" });
      toast.success("Automatización pausada");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "No se pudo pausar");
    } finally {
      setPublishing(false);
    }
  };

  /** Vuelve a lo publicado (se puede recuperar con «Atrás»). */
  const discard = () => change({ ...current(), triggers: automation.triggers, steps: automation.steps });

  const setSteps = (steps: Step[]) => change({ ...current(), steps });
  const setTriggers = (triggers: Trigger[]) => change({ ...current(), triggers });

  const addTrigger = (type: TriggerType) => {
    const t: Trigger = { id: newId(), type, config: defaultTriggerConfig(type) };
    setTriggers([...current().triggers, t]);
    setSelection({ kind: "trigger", id: t.id });
  };

  const add = (listPath: ListPath, index: number, type: Step["type"]) => {
    setSteps(insertStep(current().steps, listPath, index, newStep(type)));
    setSelection({ kind: "step", path: [...listPath, index] });
  };

  const confirmRemove = (path: StepPath) => {
    const step = stepAt(current().steps, path);
    if (step && nestedCount(step) > 0) { setPendingDelete(path); return; }
    remove(path);
  };

  const remove = (path: StepPath) => {
    setSteps(removeStep(current().steps, path));
    setSelection(null);
  };

  const selectedStep = selection?.kind === "step" ? stepAt(draft.steps, selection.path) : undefined;
  const selectedTrigger = selection?.kind === "trigger" ? draft.triggers.find((t) => t.id === selection.id) : undefined;
  // Cada paso se valida solo, con un disparador de cita de relleno: así un SMS no sale como incompleto por la regla
  // «SMS solo con disparadores de citas», que es de la automatización entera (se revisa al publicar).
  const stepInvalid = (s: Step) => validateAutomation({ triggers: [{ id: "x", type: "appointment_booked", config: {} }], steps: [s] })
    .some((p) => !p.includes("al menos una acción") && !(s.type === "condition" && p !== "Una condición no tiene reglas."));
  const triggerInvalid = (t: Trigger) =>
    (t.type === "appointment_before" || t.type === "appointment_after" || t.type === "wa_no_reply") && !(Number(t.config?.offset_amount) > 0);

  const renderList = (list: Step[], listPath: ListPath): React.ReactNode => {
    const last = list[list.length - 1];
    return (
      <div className="flex flex-col items-center">
        <AddStepButton onAdd={(t) => add(listPath, 0, t)} />
        {list.map((s, i) => {
          const path: StepPath = [...listPath, i];
          const meta = STEP_META[s.type];
          return (
            <Fragment key={s.id}>
              <NodeCard
                icon={meta.icon} tone={meta.tone} label={meta.label} summary={stepSummary(s, labelCtx)}
                selected={selection?.kind === "step" && samePath(selection.path, path)}
                invalid={stepInvalid(s)}
                onClick={() => setSelection({ kind: "step", path })}
              />
              {s.type === "condition" ? (
                <div className="flex flex-col items-center">
                  <Line />
                  <div className="relative flex gap-8 items-start pt-4">
                    <div className="absolute top-0 left-[25%] right-[25%] border-t border-border" />
                    {(["yes", "no"] as const).map((b) => (
                      <div key={b} className="relative flex flex-col items-center min-w-[260px]">
                        <div className="absolute -top-4 left-1/2 w-px h-4 bg-border" />
                        <span className={cn(
                          "rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider",
                          b === "yes" ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-400" : "bg-rose-500/15 text-rose-700 dark:text-rose-400",
                        )}>
                          {b === "yes" ? "Sí" : "No"}
                        </span>
                        {renderList(s[b], [...path, b])}
                      </div>
                    ))}
                  </div>
                </div>
              ) : (
                <AddStepButton onAdd={(t) => add(listPath, i + 1, t)} />
              )}
            </Fragment>
          );
        })}
        {(!last || last.type !== "condition") && <EndMarker />}
      </div>
    );
  };

  const saveBadge = {
    saved: { icon: <Check size={13} />, text: unpublished && status !== "draft" ? "Borrador guardado" : "Guardado", cls: "text-muted-foreground" },
    saving: { icon: <Loader2 size={13} className="animate-spin" />, text: "Guardando…", cls: "text-muted-foreground" },
    error: { icon: <CloudOff size={13} />, text: "Error al guardar", cls: "text-destructive" },
  }[saveState];

  return (
    <div className="space-y-4">
      {/* Cabecera */}
      <div className="flex items-start justify-between gap-3 flex-wrap">
        <div className="min-w-0">
          <button
            onClick={onBack}
            className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground hover:text-foreground mb-2 transition-colors"
          >
            <ArrowLeft size={12} /> Automatizaciones
          </button>
          {editingName ? (
            <Input
              value={draft.name}
              onChange={(e) => change({ ...current(), name: e.target.value })}
              onBlur={() => setEditingName(false)}
              onKeyDown={(e) => { if (e.key === "Enter" || e.key === "Escape") setEditingName(false); }}
              autoFocus
              className="h-10 max-w-sm text-lg font-semibold"
            />
          ) : (
            <div className="flex items-center gap-2">
              <h1 className="text-xl font-semibold truncate">{draft.name || "Sin nombre"}</h1>
              <button onClick={() => setEditingName(true)} className="p-1 rounded-lg text-muted-foreground hover:text-foreground hover:bg-secondary" aria-label="Renombrar">
                <Pencil size={13} />
              </button>
            </div>
          )}
          {!ctx?.account.isMain && ctx?.account.name && (
            <p className="text-xs text-muted-foreground mt-0.5">Subcuenta · {ctx.account.name}</p>
          )}
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          {saveState === "error" ? (
            <button onClick={() => void persist()} className={cn("flex items-center gap-1.5 text-xs font-medium underline underline-offset-2", saveBadge.cls)}>
              {saveBadge.icon} {saveBadge.text} · Reintentar
            </button>
          ) : (
            <span className={cn("flex items-center gap-1.5 text-xs font-medium", saveBadge.cls)} aria-live="polite">
              {saveBadge.icon} {saveBadge.text}
            </span>
          )}
          <Button
            variant="outline"
            onClick={undo}
            disabled={!historySize}
            className="rounded-xl gap-1.5"
            title={historySize ? `Deshacer el último cambio (${historySize} disponible${historySize === 1 ? "" : "s"})` : "No hay cambios para deshacer"}
          >
            <Undo2 size={14} /> Atrás
            {historySize > 0 && <span className="text-[10px] font-semibold text-muted-foreground">{historySize}</span>}
          </Button>
          {unpublished && status !== "draft" && (
            <Button variant="ghost" onClick={discard} className="rounded-xl gap-1.5 text-muted-foreground" title="Volver a lo que está publicado">
              <RotateCcw size={14} /> Descartar cambios
            </Button>
          )}
          {status === "active" && (
            <Button variant="outline" onClick={pause} disabled={publishing} className="rounded-xl gap-1.5">
              <Pause size={14} /> Pausar
            </Button>
          )}
          <Button
            onClick={publish}
            disabled={publishing || (status === "active" && !unpublished)}
            className="rounded-xl gap-1.5"
          >
            {publishing ? <Loader2 size={14} className="animate-spin" /> : <Rocket size={14} />}
            {status === "active" ? (unpublished ? "Publicar cambios" : "Publicada") : "Publicar"}
          </Button>
        </div>
      </div>

      <div className={cn(
        "flex items-start gap-2 rounded-xl border px-3 py-2.5 text-xs",
        status === "active" && !unpublished
          ? "border-emerald-300/60 bg-emerald-50/60 text-emerald-800 dark:border-emerald-800/40 dark:bg-emerald-950/20 dark:text-emerald-300"
          : "border-amber-300/60 bg-amber-50/60 text-amber-800 dark:border-amber-700/40 dark:bg-amber-950/20 dark:text-amber-300",
      )}>
        {status === "active" && !unpublished ? <Check size={14} className="shrink-0 mt-0.5" /> : <AlertTriangle size={14} className="shrink-0 mt-0.5" />}
        <div>
          <p className="font-semibold">
            {status === "draft" ? "Borrador: todavía no está funcionando. Tus cambios se guardan solos; pulsa «Publicar» para ponerla en vivo."
              : status === "paused" ? "Pausada: no se ejecuta. Pulsa «Publicar» para volver a activarla."
              : unpublished ? "En vivo con la versión anterior. Tus cambios están guardados como borrador hasta que pulses «Publicar cambios»."
              : "En vivo."}
          </p>
          {problems.length > 0 && (status !== "active" || unpublished) && (
            <div className="mt-1 font-normal">
              <p>Para publicar falta:</p>
              {problems.map((p) => <p key={p}>· {p}</p>)}
            </div>
          )}
        </div>
      </div>
      {automation.last_error && (
        <div className="flex items-start gap-2 rounded-xl border border-destructive/30 bg-destructive/5 px-3 py-2.5 text-xs text-destructive">
          <AlertTriangle size={14} className="shrink-0 mt-0.5" />
          <div>
            <p className="font-semibold">Último error ({automation.errors_count} en total)</p>
            <p className="text-destructive/80">{automation.last_error}</p>
          </div>
        </div>
      )}

      {/* Lienzo + panel */}
      <div className="flex gap-4 items-start">
        <div className="flex-1 min-w-0 rounded-3xl border bg-muted/30 bg-[radial-gradient(hsl(var(--border))_1px,transparent_1px)] [background-size:18px_18px] overflow-x-auto">
          <div className="min-w-fit flex flex-col items-center px-6 py-8">
            {draft.triggers.length > 1 && (
              <p className="mb-2 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">Cuando ocurra cualquiera de estos</p>
            )}
            <div className="flex flex-wrap justify-center gap-3 max-w-[836px]">
              {draft.triggers.map((t) => {
                const def = triggerDef(t.type);
                return (
                  <NodeCard
                    key={t.id}
                    icon={def ? GROUP_ICON[def.group] : TRIGGER_ICON}
                    tone="bg-primary/10 text-primary"
                    label={def ? `Disparador · ${def.label}` : "Disparador"}
                    summary={triggerSummary(t, labelCtx)}
                    selected={selection?.kind === "trigger" && selection.id === t.id}
                    invalid={triggerInvalid(t)}
                    accent
                    onClick={() => setSelection({ kind: "trigger", id: t.id })}
                  />
                );
              })}
              <button
                type="button"
                onClick={() => setSelection({ kind: "add_trigger" })}
                className={cn(
                  "w-[260px] min-h-[62px] rounded-2xl border-2 border-dashed bg-background/60 flex items-center justify-center gap-2 text-xs font-semibold transition-colors",
                  selection?.kind === "add_trigger"
                    ? "border-primary text-primary bg-primary/5"
                    : "border-border text-muted-foreground hover:border-primary/50 hover:text-primary",
                )}
              >
                <Plus size={14} /> Agregar disparador
              </button>
            </div>
            {renderList(draft.steps, [])}
          </div>
        </div>

        {selection?.kind === "add_trigger" && (
          <PanelShell kind="trigger" title="Agregar disparador" subtitle="Qué pone en marcha la automatización" onClose={() => setSelection(null)}>
            <TriggerPicker isMain={isMain} used={draft.triggers.map((t) => t.type)} onPick={addTrigger} />
          </PanelShell>
        )}
        {selection?.kind === "trigger" && selectedTrigger && (
          <PanelShell
            key={selectedTrigger.id}
            kind="trigger"
            title={triggerDef(selectedTrigger.type)?.label ?? "Disparador"}
            onClose={() => setSelection(null)}
            onDelete={() => { setTriggers(current().triggers.filter((t) => t.id !== selectedTrigger.id)); setSelection(null); }}
          >
            <TriggerSettings
              trigger={selectedTrigger}
              onChange={(next) => setTriggers(current().triggers.map((t) => (t.id === next.id ? next : t)))}
              forms={labelCtx.forms}
              calendars={labelCtx.calendars}
              accountTz={accountTz}
            />
          </PanelShell>
        )}
        {selection?.kind === "step" && selectedStep && (
          <PanelShell
            key={selectedStep.id}
            kind={selectedStep.type}
            onClose={() => setSelection(null)}
            onDelete={() => confirmRemove(selection.path)}
          >
            <StepEditor
              step={selectedStep}
              onChange={(s) => setSteps(updateStep(current().steps, selection.path, s))}
              vars={vars}
              isMain={isMain}
              templates={templates}
              accountTz={accountTz}
              sampleVars={sampleVars}
            />
          </PanelShell>
        )}
      </div>

      <DeleteConfirmDialog
        open={!!pendingDelete}
        onOpenChange={(o) => { if (!o) setPendingDelete(null); }}
        onConfirm={() => { if (pendingDelete) remove(pendingDelete); setPendingDelete(null); }}
        description="Se eliminará esta condición junto con todos los pasos de sus ramas Sí y No. Puedes recuperarla con «Atrás»."
      />
    </div>
  );
};

export default AutomationEditor;
