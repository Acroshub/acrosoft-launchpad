import { Fragment, useEffect, useMemo, useState } from "react";
import { ArrowLeft, Loader2, Pencil, Plus, AlertTriangle, Flag } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import DeleteConfirmDialog from "@/components/shared/DeleteConfirmDialog";
import { cn } from "@/lib/utils";
import { useForms, useCalendars, useBusinessProfile } from "@/hooks/useCrmData";
import { useAccount } from "@/hooks/accountContext";
import { useAdminWaTemplates, useAutomation, useUpdateAutomation, type AutomationStatus } from "@/hooks/useAutomations";
import {
  DEFAULT_TZ, stepAt, triggerDef, validateAutomation,
  type Step, type StepPath, type TriggerConfig, type TriggerType,
} from "../../../../supabase/functions/_shared/automation-core";
import { insertStep, nestedCount, newStep, removeStep, updateStep, type ListPath } from "@/lib/automationTree";
import { STEP_META, TRIGGER_ICON, stepSummary, triggerSummary, availableVars, type LabelCtx } from "./automationLabels";
import { PanelShell, StepEditor, TriggerEditor } from "./StepPanel";

interface Draft {
  name: string;
  trigger_type: TriggerType | null;
  trigger_config: TriggerConfig;
  steps: Step[];
}

type Selection = { kind: "trigger" } | { kind: "step"; path: StepPath } | null;

const samePath = (a: StepPath, b: StepPath) => a.length === b.length && a.every((x, i) => x === b[i]);

// ─── Piezas del lienzo ───────────────────────────────────────────────────────────────────────────

const Line = ({ className }: { className?: string }) => <div className={cn("w-px h-5 bg-border", className)} />;

const ADD_OPTIONS: { group: string; items: { type: Step["type"]; disabled?: boolean; note?: string }[] }[] = [
  { group: "Comunicación", items: [{ type: "push" }, { type: "email" }, { type: "whatsapp" }, { type: "sms", disabled: true, note: "Próximamente" }] },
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
  const { data: automation, isLoading } = useAutomation(id);
  const update = useUpdateAutomation();
  const ctx = useAccount();
  const isMain = ctx?.account.isMain ?? true;
  const { data: forms = [] } = useForms();
  const { data: calendars = [] } = useCalendars();
  const { data: templates = [] } = useAdminWaTemplates();
  const { data: profile } = useBusinessProfile();
  const accountTz = profile?.timezone || DEFAULT_TZ;

  const [draft, setDraft] = useState<Draft | null>(null);
  const [saved, setSaved] = useState<string>("");
  const [selection, setSelection] = useState<Selection>(null);
  const [editingName, setEditingName] = useState(false);
  const [pendingDelete, setPendingDelete] = useState<StepPath | null>(null);
  const [leaving, setLeaving] = useState(false);

  useEffect(() => {
    if (!automation || draft) return;
    const d: Draft = {
      name: automation.name, trigger_type: automation.trigger_type,
      trigger_config: automation.trigger_config ?? {}, steps: automation.steps ?? [],
    };
    setDraft(d);
    setSaved(JSON.stringify(d));
    if (!automation.trigger_type) setSelection({ kind: "trigger" });
  }, [automation, draft]);

  const dirty = !!draft && JSON.stringify(draft) !== saved;

  const labelCtx: LabelCtx = useMemo(() => ({
    forms: forms.map((f) => ({ id: f.id, name: f.name })),
    calendars: calendars.map((c) => ({ id: c.id, name: c.name })),
    templates: templates.map((t) => ({ id: t.id, name: t.name })),
  }), [forms, calendars, templates]);

  const vars = useMemo(
    () => (draft ? availableVars(draft.trigger_type, draft.trigger_config, forms as { id: string; fields: unknown }[]) : []),
    [draft, forms],
  );

  if (isLoading || !draft || !automation) {
    return <div className="flex items-center justify-center p-24"><Loader2 size={22} className="animate-spin text-muted-foreground" /></div>;
  }

  const status = automation.status;
  const problems = validateAutomation(draft);

  const save = async (nextStatus?: AutomationStatus) => {
    try {
      await update.mutateAsync({ id, ...draft, ...(nextStatus ? { status: nextStatus } : {}) });
      setSaved(JSON.stringify(draft));
      toast.success(nextStatus === "active" ? "Automatización activada" : nextStatus === "paused" ? "Automatización pausada" : "Cambios guardados");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "No se pudo guardar");
    }
  };

  const toggleActive = async (on: boolean) => {
    if (on && problems.length) {
      toast.error("Antes de activarla:", { description: problems.join("\n") });
      return;
    }
    await save(on ? "active" : "paused");
  };

  const setSteps = (steps: Step[]) => setDraft({ ...draft, steps });

  const add = (listPath: ListPath, index: number, type: Step["type"]) => {
    setSteps(insertStep(draft.steps, listPath, index, newStep(type)));
    setSelection({ kind: "step", path: [...listPath, index] });
  };

  const confirmRemove = (path: StepPath) => {
    const step = stepAt(draft.steps, path);
    if (step && nestedCount(step) > 0) { setPendingDelete(path); return; }
    remove(path);
  };

  const remove = (path: StepPath) => {
    setSteps(removeStep(draft.steps, path));
    setSelection(null);
  };

  const selectedStep = selection?.kind === "step" ? stepAt(draft.steps, selection.path) : undefined;
  const stepInvalid = (s: Step) => validateAutomation({ trigger_type: "contact_created", trigger_config: {}, steps: [s] })
    .some((p) => !p.includes("al menos una acción") && !(s.type === "condition" && p !== "Una condición no tiene reglas."));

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

  const def = triggerDef(draft.trigger_type);

  return (
    <div className="space-y-4">
      {/* Cabecera */}
      <div className="flex items-start justify-between gap-3 flex-wrap">
        <div className="min-w-0">
          <button
            onClick={() => (dirty ? setLeaving(true) : onBack())}
            className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground hover:text-foreground mb-2 transition-colors"
          >
            <ArrowLeft size={12} /> Automatizaciones
          </button>
          {editingName ? (
            <Input
              value={draft.name}
              onChange={(e) => setDraft({ ...draft, name: e.target.value })}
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
        <div className="flex items-center gap-3">
          <label className="flex items-center gap-2 rounded-xl border bg-card px-3 py-2 cursor-pointer">
            <Switch checked={status === "active"} onCheckedChange={toggleActive} disabled={update.isPending} />
            <span className={cn("text-xs font-semibold", status === "active" ? "text-emerald-600 dark:text-emerald-400" : "text-muted-foreground")}>
              {status === "active" ? "Activa" : status === "paused" ? "Pausada" : "Borrador"}
            </span>
          </label>
          <Button onClick={() => save()} disabled={!dirty || update.isPending} className="rounded-xl">
            {update.isPending && <Loader2 size={14} className="mr-1.5 animate-spin" />}
            {dirty ? "Guardar" : "Guardado"}
          </Button>
        </div>
      </div>

      {status === "active" && problems.length > 0 && (
        <div className="flex items-start gap-2 rounded-xl border border-amber-300/60 bg-amber-50/60 dark:border-amber-700/40 dark:bg-amber-950/20 px-3 py-2.5 text-xs text-amber-800 dark:text-amber-300">
          <AlertTriangle size={14} className="shrink-0 mt-0.5" />
          <div>{problems.map((p) => <p key={p}>{p}</p>)}</div>
        </div>
      )}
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
            <NodeCard
              icon={TRIGGER_ICON}
              tone="bg-primary/10 text-primary"
              label={def ? `Disparador · ${def.label}` : "Disparador"}
              summary={triggerSummary(draft.trigger_type, draft.trigger_config, labelCtx)}
              selected={selection?.kind === "trigger"}
              invalid={!draft.trigger_type}
              accent
              onClick={() => setSelection({ kind: "trigger" })}
            />
            {renderList(draft.steps, [])}
          </div>
        </div>

        {selection?.kind === "trigger" && (
          <PanelShell kind="trigger" onClose={() => setSelection(null)}>
            <TriggerEditor
              type={draft.trigger_type}
              config={draft.trigger_config}
              onChange={(trigger_type, trigger_config) => setDraft({ ...draft, trigger_type, trigger_config })}
              isMain={isMain}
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
              onChange={(s) => setSteps(updateStep(draft.steps, selection.path, s))}
              vars={vars}
              isMain={isMain}
              templates={templates}
              accountTz={accountTz}
            />
          </PanelShell>
        )}
      </div>

      <DeleteConfirmDialog
        open={!!pendingDelete}
        onOpenChange={(o) => { if (!o) setPendingDelete(null); }}
        onConfirm={() => { if (pendingDelete) remove(pendingDelete); setPendingDelete(null); }}
        description="Se eliminará esta condición junto con todos los pasos de sus ramas Sí y No."
      />
      <DeleteConfirmDialog
        open={leaving}
        onOpenChange={setLeaving}
        onConfirm={() => { setLeaving(false); onBack(); }}
        description="Tienes cambios sin guardar. Si sales ahora se pierden."
      />
    </div>
  );
};

export default AutomationEditor;
