import { Plus, Trash2, X, Info } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import {
  CONDITION_OPS, SMS_OPT_OUT_TEXT, TRIGGERS, TRIGGER_GROUPS, WEEKDAYS, renderTemplate, smsBody, triggerDef,
  type ConditionOp, type EmailRecipient, type PushRecipient, type SmsRecipient, type Step, type Trigger, type TriggerConfig, type TriggerType, type VarDef, type Vars,
} from "../../../../supabase/functions/_shared/automation-core";
import { GROUP_ICON, STEP_META, TRIGGER_ICON } from "./automationLabels";
import { VarField, VariablePicker } from "./VarField";
import type { AdminWaTemplate } from "@/hooks/useAutomations";
import { openSettingsTab } from "@/lib/crmNav";

const selectCls = "w-full h-9 rounded-lg border border-input bg-background px-3 text-base md:text-sm focus:outline-none focus:ring-1 focus:ring-primary";

const Field = ({ label, children, hint }: { label: string; children: React.ReactNode; hint?: string }) => (
  <div className="space-y-1.5">
    <label className="text-xs font-semibold text-foreground">{label}</label>
    {children}
    {hint && <p className="text-[11px] text-muted-foreground leading-snug">{hint}</p>}
  </div>
);

const Segmented = <T extends string>({ value, options, onChange }: { value: T; options: { value: T; label: string }[]; onChange: (v: T) => void }) => (
  <div className="inline-flex w-full items-center gap-0.5 bg-secondary/60 rounded-xl p-1">
    {options.map((o) => (
      <button
        key={o.value}
        type="button"
        onClick={() => onChange(o.value)}
        className={cn(
          "flex-1 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all",
          value === o.value ? "bg-primary text-primary-foreground shadow-sm" : "text-muted-foreground hover:text-foreground",
        )}
      >
        {o.label}
      </button>
    ))}
  </div>
);

const DayToggles = ({ days, onChange }: { days: number[]; onChange: (d: number[]) => void }) => (
  <div className="flex gap-1">
    {WEEKDAYS.map((d, i) => {
      const on = days.includes(i);
      return (
        <button
          key={d}
          type="button"
          onClick={() => onChange(on ? days.filter((x) => x !== i) : [...days, i].sort())}
          className={cn(
            "flex-1 h-8 rounded-lg text-[11px] font-semibold border transition-colors",
            on ? "bg-primary text-primary-foreground border-primary" : "bg-background text-muted-foreground hover:text-foreground",
          )}
        >
          {d}
        </button>
      );
    })}
  </div>
);

const MonthDayToggles = ({ days, onChange }: { days: number[]; onChange: (d: number[]) => void }) => (
  <div className="grid grid-cols-7 gap-1">
    {Array.from({ length: 31 }, (_, i) => i + 1).map((d) => {
      const on = days.includes(d);
      return (
        <button
          key={d}
          type="button"
          onClick={() => onChange(on ? days.filter((x) => x !== d) : [...days, d].sort((a, b) => a - b))}
          className={cn(
            "h-8 rounded-lg text-[11px] font-semibold border transition-colors",
            on ? "bg-primary text-primary-foreground border-primary" : "bg-background text-muted-foreground hover:text-foreground",
          )}
        >
          {d}
        </button>
      );
    })}
  </div>
);

const Note = ({ children, tone = "info" }: { children: React.ReactNode; tone?: "info" | "warn" }) => (
  <div className={cn(
    "flex items-start gap-2 rounded-xl border px-3 py-2.5 text-[11px] leading-snug",
    tone === "warn" ? "border-amber-300/60 bg-amber-50/60 text-amber-800 dark:border-amber-700/40 dark:bg-amber-950/20 dark:text-amber-300" : "border-border bg-secondary/40 text-muted-foreground",
  )}>
    <Info size={13} className="shrink-0 mt-0.5" />
    <div>{children}</div>
  </div>
);

// ─── Disparadores ────────────────────────────────────────────────────────────────────────────────

/** Lista para elegir un disparador nuevo (solo se muestra al pulsar «Agregar disparador»). */
export const TriggerPicker = ({
  isMain, used, onPick,
}: {
  isMain: boolean;
  /** Tipos que ya tiene la automatización (se marcan, pero se pueden repetir con otro filtro). */
  used: TriggerType[];
  onPick: (type: TriggerType) => void;
}) => (
  <div className="space-y-4">
    {TRIGGER_GROUPS.map((g) => {
      const items = TRIGGERS.filter((t) => t.group === g && (isMain || !t.mainOnly));
      if (!items.length) return null;
      const Icon = GROUP_ICON[g];
      return (
        <div key={g} className="space-y-1.5">
          <p className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
            <Icon size={12} /> {g}
          </p>
          <div className="grid gap-1.5">
            {items.map((t) => (
              <button
                key={t.type}
                type="button"
                onClick={() => onPick(t.type)}
                className="text-left rounded-xl border px-3 py-2 transition-colors hover:border-primary/40 hover:bg-primary/5"
              >
                <p className="text-xs font-semibold flex items-center gap-1.5">
                  {t.label}
                  {used.includes(t.type) && <span className="text-[10px] font-medium text-muted-foreground">· ya añadido</span>}
                </p>
                <p className="text-[11px] text-muted-foreground leading-snug">{t.description}</p>
              </button>
            ))}
          </div>
        </div>
      );
    })}
    {!isMain && <Note>Las subcuentas no tienen WhatsApp IA ni Ventas, por eso esos disparadores no aparecen aquí.</Note>}
  </div>
);

/** Ajustes de un disparador ya añadido. */
export const TriggerSettings = ({
  trigger, onChange, forms, calendars, accountTz,
}: {
  trigger: Trigger;
  onChange: (t: Trigger) => void;
  forms: { id: string; name: string }[];
  calendars: { id: string; name: string }[];
  accountTz: string;
}) => {
  const { type } = trigger;
  const config = trigger.config ?? {};
  const def = triggerDef(type);
  const set = (patch: Partial<TriggerConfig>) => onChange({ ...trigger, config: { ...config, ...patch } });
  const calendarSelect = (
    <Field label="Calendario">
      <select className={selectCls} value={config.calendar_id ?? ""} onChange={(e) => set({ calendar_id: e.target.value || null })}>
        <option value="">Cualquier calendario</option>
        {calendars.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
      </select>
    </Field>
  );

  return (
    <div className="space-y-4">
      {def && <p className="text-xs text-muted-foreground leading-snug">{def.description}</p>}
      {type === "form_submitted" && (
        <Field label="Formulario">
          <select className={selectCls} value={config.form_id ?? ""} onChange={(e) => set({ form_id: e.target.value || null })}>
            <option value="">Cualquier formulario</option>
            {forms.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}
          </select>
        </Field>
      )}
      {(type === "appointment_booked" || type === "appointment_rescheduled" || type === "appointment_cancelled") && calendarSelect}
      {(type === "appointment_before" || type === "appointment_after") && (
        <>
          <Field label={type === "appointment_before" ? "Cuánto antes de la cita" : "Cuánto después de la cita"}>
            <div className="flex gap-2">
              <Input type="number" min={1} value={config.offset_amount ?? ""} onChange={(e) => set({ offset_amount: Number(e.target.value) })} className="h-9 w-24" />
              <select className={selectCls} value={config.offset_unit ?? "hours"} onChange={(e) => set({ offset_unit: e.target.value as TriggerConfig["offset_unit"] })}>
                <option value="minutes">minutos</option>
                <option value="hours">horas</option>
                <option value="days">días</option>
              </select>
            </div>
          </Field>
          {type === "appointment_before" && (
            <div className="space-y-2">
              <label className="flex items-center justify-between gap-3">
                <span className="text-sm font-medium">Evitar la madrugada</span>
                <Switch
                  checked={!!config.quiet_before}
                  onCheckedChange={(on) => set(on ? { quiet_before: "08:00", quiet_send_at: "20:00" } : { quiet_before: null, quiet_send_at: null })}
                />
              </label>
              {config.quiet_before && (
                <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
                  <span>Antes de las</span>
                  <Input type="time" value={config.quiet_before} onChange={(e) => set({ quiet_before: e.target.value })} className="h-9 w-32" />
                  <span>→ a las</span>
                  <Input type="time" value={config.quiet_send_at ?? "20:00"} onChange={(e) => set({ quiet_send_at: e.target.value })} className="h-9 w-32" />
                  <span>del día anterior</span>
                </div>
              )}
            </div>
          )}
          {calendarSelect}
          <Note>Solo citas confirmadas. Si la cita se reprograma, se vuelve a disparar para la nueva hora.</Note>
        </>
      )}
      {type === "wa_no_reply" && (
        <>
          <Field label="Tiempo sin escribir">
            <div className="flex gap-2">
              <Input type="number" min={1} value={config.offset_amount ?? ""} onChange={(e) => set({ offset_amount: Number(e.target.value) })} className="h-9 w-24" />
              <select className={selectCls} value={config.offset_unit ?? "hours"} onChange={(e) => set({ offset_unit: e.target.value as TriggerConfig["offset_unit"] })}>
                <option value="minutes">minutos</option>
                <option value="hours">horas</option>
                <option value="days">días</option>
              </select>
            </div>
          </Field>
          <Note>Una vez por conversación. Si el cliente escribe durante una espera, se detiene. Pasadas 24 h sin respuesta, solo llegan plantillas.</Note>
        </>
      )}
      {type === "contact_tag_added" && (
        <Field label="Etiqueta" hint="Vacío = cualquier etiqueta nueva.">
          <Input value={config.tag ?? ""} onChange={(e) => set({ tag: e.target.value })} placeholder="ej. website-tree" className="h-9" />
        </Field>
      )}
      {type === "schedule" && (
        <>
          <Field label="Repetir">
            <Segmented
              value={config.repeat ?? "daily"}
              options={[{ value: "daily", label: "Cada día" }, { value: "weekly", label: "Días de la semana" }, { value: "monthly", label: "Días del mes" }]}
              onChange={(repeat) => set({ repeat })}
            />
          </Field>
          {config.repeat === "weekly" && (
            <Field label="Días"><DayToggles days={config.days ?? []} onChange={(days) => set({ days })} /></Field>
          )}
          {config.repeat === "monthly" && (
            <Field label="Días del mes" hint="Si el mes no tiene ese día (31 en abril), arranca el último día del mes.">
              <MonthDayToggles days={config.month_days ?? []} onChange={(month_days) => set({ month_days })} />
            </Field>
          )}
          <Field label="Hora" hint={`Zona horaria de la cuenta: ${accountTz} (se cambia en Mi Negocio).`}>
            <Input type="time" value={config.time ?? "06:00"} onChange={(e) => set({ time: e.target.value })} className="h-9 w-32" />
          </Field>
          <Note>
            No va ligado a ningún contacto: sirve para avisos al superadmin, al dueño de la cuenta o a un correo fijo.
            Las variables de «Agenda del día» traen las citas confirmadas de hoy, por ejemplo {"{{agenda.citas_hoy}}"}.
          </Note>
        </>
      )}
      {(type === "contact_created" || type === "sale_created") && <Note>Este disparador no tiene ajustes.</Note>}
      {def?.group === "WhatsApp IA" && (
        <Note>Lo dispara el agente de WhatsApp IA de la cuenta principal. Las variables «Aviso» traen el texto que arma el agente.</Note>
      )}
      {def?.group === "SMS" && (
        <Note>Lo dispara un SMS que alguien manda al número de Acros Software. «Mensaje» trae quién escribe y el texto. Quien responde STOP o START no lo dispara.</Note>
      )}
    </div>
  );
};

// ─── Pasos ───────────────────────────────────────────────────────────────────────────────────────

export const StepEditor = ({
  step, onChange, vars, isMain, templates, accountTz, sampleVars,
}: {
  step: Step;
  onChange: (s: Step) => void;
  vars: VarDef[];
  isMain: boolean;
  templates: AdminWaTemplate[];
  accountTz: string;
  /** Datos de ejemplo para las vistas previas (exampleVars). */
  sampleVars: Vars;
}) => {
  const hasContact = vars.some((v) => v.group === "contacto");

  if (step.type === "push") {
    const toggle = (r: PushRecipient) => onChange({ ...step, to: step.to.includes(r) ? step.to.filter((x) => x !== r) : [...step.to, r] });
    const options: { value: PushRecipient; label: string; hint: string }[] = [
      { value: "superadmin", label: "Superadmin (tú)", hint: "En todos tus aparatos con push activado." },
      ...(!isMain ? [{ value: "owner" as const, label: "Dueño de la subcuenta", hint: "El cliente de esta subcuenta." }] : []),
      { value: "staff", label: "Staff de la cuenta", hint: "Todo el staff activo de esta cuenta." },
    ];
    return (
      <div className="space-y-4">
        <Field label="Enviar a">
          <div className="space-y-1.5">
            {options.map((o) => (
              <label key={o.value} className="flex items-start gap-2.5 rounded-xl border px-3 py-2 cursor-pointer hover:bg-secondary/40">
                <input type="checkbox" className="mt-0.5 h-4 w-4 rounded border-input" checked={step.to.includes(o.value) || (isMain && o.value === "superadmin" && step.to.includes("owner"))}
                  onChange={() => isMain && o.value === "superadmin" && step.to.includes("owner")
                    ? onChange({ ...step, to: step.to.filter((x) => x !== "owner" && x !== "superadmin") })
                    : toggle(o.value)} />
                <span>
                  <span className="block text-xs font-semibold">{o.label}</span>
                  <span className="block text-[11px] text-muted-foreground">{o.hint}</span>
                </span>
              </label>
            ))}
          </div>
        </Field>
        <VarField label="Título" value={step.title} onChange={(title) => onChange({ ...step, title })} vars={vars} placeholder="ej. 📅 Nueva cita · {{contacto.nombre}}" />
        <VarField label="Mensaje" value={step.body} onChange={(body) => onChange({ ...step, body })} vars={vars} multiline rows={3} placeholder="ej. {{cita.fecha_hora}}" />
        <VarField label="Al tocar la notificación, abrir" value={step.url ?? ""} onChange={(url) => onChange({ ...step, url })} vars={vars} placeholder="/crm" hint="Vacío = abre el CRM. Puedes usar {{cita.enlace}} para abrir la cita en la vista pública." />
      </div>
    );
  }

  if (step.type === "email") {
    return (
      <div className="space-y-4">
        <Field label="Enviar a">
          <select className={selectCls} value={step.to} onChange={(e) => onChange({ ...step, to: e.target.value as EmailRecipient })}>
            {hasContact && <option value="contact">El contacto</option>}
            <option value="superadmin">Superadmin (tú)</option>
            {!isMain && <option value="owner">Dueño de la subcuenta</option>}
            <option value="custom">Otro correo</option>
          </select>
        </Field>
        {step.to === "custom" && (
          <VarField label="Correo(s)" value={step.address ?? ""} onChange={(address) => onChange({ ...step, address })} vars={vars} placeholder="ventas@negocio.com, otro@negocio.com" />
        )}
        <VarField label="Asunto" value={step.subject} onChange={(subject) => onChange({ ...step, subject })} vars={vars} placeholder="ej. Tu cita del {{cita.fecha}}" />
        <VarField label="Mensaje" value={step.body} onChange={(body) => onChange({ ...step, body })} vars={vars} multiline rows={7} placeholder="Hola {{contacto.nombre}}, …" />
        <Note>Sale desde el correo de la plataforma con el nombre de la cuenta como remitente.</Note>
      </div>
    );
  }

  if (step.type === "whatsapp") {
    const tpl = templates.find((t) => t.id === step.template_id);
    const nVars = tpl ? Array.from(new Set(Array.from((tpl.body_text ?? "").matchAll(/\{\{(\d+)\}\}/g), (m) => Number(m[1])))).length : 0;
    const tplVars = Array.from({ length: nVars }, (_, i) => step.template_vars?.[i] ?? "");
    return (
      <div className="space-y-4">
        <Note>Se envía desde el WhatsApp del superadmin (las subcuentas no tienen número propio).</Note>
        <Field label="Enviar a">
          <select className={selectCls} value={step.to} onChange={(e) => onChange({ ...step, to: e.target.value as SmsRecipient })}>
            {hasContact && <option value="contact">El contacto</option>}
            {isMain
              ? <option value="owner">Superadmin (tú)</option>
              : <><option value="owner">Dueño de la subcuenta</option><option value="superadmin">Superadmin (tú)</option></>}
            <option value="custom">Otro número</option>
          </select>
        </Field>
        {(step.to === "owner" || step.to === "superadmin") && (
          <Note>Se usa el teléfono de Ajustes › Mi Cuenta de {step.to === "owner" && !isMain ? "esa cuenta" : "tu cuenta"}.</Note>
        )}
        {step.to === "custom" && (
          <VarField label="Número(s) con código de país" value={step.phone ?? ""} onChange={(phone) => onChange({ ...step, phone })} vars={vars} placeholder="+1 555 123 4567, +1 555 987 6543" />
        )}
        <Segmented
          value={step.mode}
          options={[{ value: "template", label: "Plantilla aprobada" }, { value: "text", label: "Texto libre" }]}
          onChange={(mode) => onChange({ ...step, mode })}
        />
        {step.mode === "template" ? (
          <>
            <Field label="Plantilla">
              <select className={selectCls} value={step.template_id ?? ""} onChange={(e) => onChange({ ...step, template_id: e.target.value || undefined, template_vars: [] })}>
                <option value="">Elige una plantilla</option>
                {templates.map((t) => <option key={t.id} value={t.id}>{t.name} ({t.language})</option>)}
              </select>
            </Field>
            {!templates.length && (
              <Note tone="warn">
                No hay plantillas aprobadas por Meta.{" "}
                {isMain
                  ? <>Créalas en <button type="button" onClick={() => openSettingsTab("plantillas")} className="font-medium underline">Ajustes › Plantillas de WhatsApp</button>.</>
                  : "Créalas desde la cuenta principal, en Ajustes › Plantillas de WhatsApp."}
              </Note>
            )}
            {tpl && (
              <div className="rounded-xl bg-emerald-50/60 dark:bg-emerald-950/20 border border-emerald-200/60 dark:border-emerald-800/40 px-3 py-2.5 text-xs whitespace-pre-wrap leading-relaxed">
                {tpl.body_text}
              </div>
            )}
            {tplVars.map((v, i) => (
              <VarField
                key={i}
                label={`Valor de {{${i + 1}}}${tpl?.variable_labels?.[i] ? ` · ${tpl.variable_labels[i]}` : ""}`}
                value={v}
                onChange={(val) => { const next = [...tplVars]; next[i] = val; onChange({ ...step, template_vars: next }); }}
                vars={vars}
              />
            ))}
          </>
        ) : (
          <>
            <VarField label="Mensaje" value={step.text ?? ""} onChange={(text) => onChange({ ...step, text })} vars={vars} multiline rows={5} />
            <Note tone="warn">WhatsApp solo entrega texto libre si la persona te escribió en las últimas 24 horas. Para avisos en frío usa una plantilla aprobada.</Note>
          </>
        )}
      </div>
    );
  }

  if (step.type === "sms") {
    // Vista previa con datos de ejemplo en lugar de las {{variables}}, como le llegaría a alguien.
    const preview = smsBody(renderTemplate(step.text ?? "", sampleVars) || "…", true);
    return (
      <div className="space-y-4">
        <Field label="Enviar a">
          <select className={selectCls} value={step.to} onChange={(e) => onChange({ ...step, to: e.target.value as SmsRecipient })}>
            {hasContact && <option value="contact">El contacto</option>}
            {isMain
              ? <option value="owner">Superadmin (tú)</option>
              : <><option value="owner">Dueño de la subcuenta</option><option value="superadmin">Superadmin (tú)</option></>}
            <option value="custom">Otro número</option>
          </select>
        </Field>
        {(step.to === "owner" || step.to === "superadmin") && (
          <Note>Se usa el teléfono de Ajustes › Mi Cuenta de {step.to === "owner" && !isMain ? "esa cuenta" : "tu cuenta"}.</Note>
        )}
        {step.to === "custom" && (
          <VarField label="Número de EE. UU. o Canadá" value={step.phone ?? ""} onChange={(phone) => onChange({ ...step, phone })} vars={vars} placeholder="+1 555 123 4567" />
        )}
        <VarField label="Mensaje" value={step.text} onChange={(text) => onChange({ ...step, text })} vars={vars} multiline rows={4} placeholder="Reminder: your consultation is tomorrow at {{cita.hora}}." />
        <div className="rounded-xl bg-muted/50 border border-border px-3 py-2.5 text-xs whitespace-pre-wrap leading-relaxed">
          <p className="mb-1.5 text-[10px] font-medium uppercase tracking-wide text-muted-foreground">Vista previa con datos de ejemplo</p>
          {preview}
          <p className="mt-1.5 text-[10px] text-muted-foreground">
            {preview.length} caracteres{preview.length > 160 ? ` · ${Math.ceil(preview.length / 153)} SMS` : ""} · «{SMS_OPT_OUT_TEXT}» solo va en el primer SMS a cada número
          </p>
        </div>
        <Note>
          Sale del número toll-free de Acros Software. Solo para citas y a números +1. Al contacto, solo si aceptó los SMS al agendar; a quien se dio de baja, nunca.
        </Note>
      </div>
    );
  }

  if (step.type === "wait") {
    const time = step.mode === "duration" ? "09:00" : step.time;
    return (
      <div className="space-y-4">
        <Segmented
          value={step.mode}
          options={[
            { value: "duration", label: "Un tiempo" },
            { value: "until_time", label: "Día de la semana" },
            { value: "until_month_day", label: "Día del mes" },
          ]}
          onChange={(mode) => onChange(
            mode === "duration" ? { id: step.id, type: "wait", mode, amount: 1, unit: "hours" }
            : mode === "until_time" ? { id: step.id, type: "wait", mode, time, days: [] }
            : { id: step.id, type: "wait", mode, time, month_days: [1] },
          )}
        />
        {step.mode === "duration" ? (
          <Field label="Esperar">
            <div className="flex gap-2">
              <Input type="number" min={1} value={step.amount || ""} onChange={(e) => onChange({ ...step, amount: Number(e.target.value) })} className="h-9 w-24" />
              <select className={selectCls} value={step.unit} onChange={(e) => onChange({ ...step, unit: e.target.value as "minutes" | "hours" | "days" })}>
                <option value="minutes">minutos</option>
                <option value="hours">horas</option>
                <option value="days">días</option>
              </select>
            </div>
          </Field>
        ) : step.mode === "until_time" ? (
          <>
            <Field label="Hasta las" hint={`Zona horaria de la cuenta: ${accountTz}.`}>
              <Input type="time" value={step.time} onChange={(e) => onChange({ ...step, time: e.target.value })} className="h-9 w-32" />
            </Field>
            <Field label="Solo estos días" hint="Ninguno marcado = el próximo día que llegue esa hora.">
              <DayToggles days={step.days ?? []} onChange={(days) => onChange({ ...step, days })} />
            </Field>
          </>
        ) : (
          <>
            <Field label="Hasta las" hint={`Zona horaria de la cuenta: ${accountTz}.`}>
              <Input type="time" value={step.time} onChange={(e) => onChange({ ...step, time: e.target.value })} className="h-9 w-32" />
            </Field>
            <Field label="Días del mes" hint="Sigue el próximo de estos días que llegue. Si el mes no tiene ese día (31 en abril), sigue el último día del mes.">
              <MonthDayToggles days={step.month_days} onChange={(month_days) => onChange({ ...step, month_days })} />
            </Field>
          </>
        )}
        <Note>Con un disparador y esta espera puedes avisar en un momento fijo: por ejemplo, «Formulario enviado» → «esperar hasta el lunes a las 9:00» → push.</Note>
      </div>
    );
  }

  // Condición
  const fieldOptions = vars;
  return (
    <div className="space-y-4">
      <Field label="Seguir por «Sí» cuando se cumplan">
        <Segmented value={step.match} options={[{ value: "all", label: "Todas las reglas" }, { value: "any", label: "Alguna regla" }]} onChange={(match) => onChange({ ...step, match })} />
      </Field>
      <div className="space-y-2">
        {step.rules.map((r, i) => {
          const op = CONDITION_OPS.find((o) => o.value === r.op);
          const setRule = (patch: Partial<typeof r>) => onChange({ ...step, rules: step.rules.map((x, j) => (j === i ? { ...x, ...patch } : x)) });
          return (
            <div key={i} className="rounded-xl border bg-secondary/20 p-2.5 space-y-2">
              <div className="flex items-center gap-2">
                <select className={selectCls} value={r.field} onChange={(e) => setRule({ field: e.target.value })}>
                  {!fieldOptions.some((v) => v.key === r.field) && <option value={r.field}>{r.field}</option>}
                  {fieldOptions.map((v) => <option key={v.key} value={v.key}>{v.label}</option>)}
                </select>
                <button type="button" onClick={() => onChange({ ...step, rules: step.rules.filter((_, j) => j !== i) })}
                  className="p-2 rounded-lg text-muted-foreground hover:text-destructive hover:bg-destructive/10 shrink-0" aria-label="Quitar regla">
                  <Trash2 size={13} />
                </button>
              </div>
              <select className={selectCls} value={r.op} onChange={(e) => setRule({ op: e.target.value as ConditionOp })}>
                {CONDITION_OPS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
              </select>
              {op?.needsValue && <Input value={r.value ?? ""} onChange={(e) => setRule({ value: e.target.value })} placeholder="Valor" className="h-9" />}
            </div>
          );
        })}
        <button
          type="button"
          onClick={() => onChange({ ...step, rules: [...step.rules, { field: fieldOptions[0]?.key ?? "contacto.email", op: "not_empty" }] })}
          className="flex items-center gap-1.5 text-xs font-medium text-primary hover:text-primary/80"
        >
          <Plus size={13} /> Añadir regla
        </button>
      </div>
      <Note>Sin importar mayúsculas ni tildes. «Contiene» sirve para etiquetas: «Etiquetas contiene vip».</Note>
    </div>
  );
};

// ─── Contenedor del panel ────────────────────────────────────────────────────────────────────────

export const PanelShell = ({
  kind, title, subtitle, onClose, onDelete, children,
}: {
  kind: Step["type"] | "trigger";
  title?: string;
  subtitle?: string;
  onClose: () => void;
  onDelete?: () => void;
  children: React.ReactNode;
}) => {
  const meta = kind === "trigger" ? { label: "Disparador", icon: TRIGGER_ICON, tone: "bg-primary/10 text-primary" } : STEP_META[kind];
  const Icon = meta.icon;
  return (
    <aside
      data-testid="automation-panel"
      className="fixed inset-0 z-50 bg-background flex flex-col lg:static lg:z-auto lg:w-[380px] lg:shrink-0 lg:rounded-2xl lg:border lg:bg-card lg:max-h-[calc(100vh-9rem)] lg:sticky lg:top-4"
    >
      <div className="flex items-center gap-3 px-4 py-3 border-b shrink-0">
        <div className={cn("w-8 h-8 rounded-lg flex items-center justify-center shrink-0", meta.tone)}><Icon size={15} /></div>
        <div className="flex-1 min-w-0">
          <p className="text-sm font-semibold leading-tight">{title ?? meta.label}</p>
          <p className="text-[11px] text-muted-foreground">{subtitle ?? (kind === "trigger" ? "Ajustes del disparador" : "Configuración del paso")}</p>
        </div>
        {onDelete && (
          <Button variant="ghost" size="icon" onClick={onDelete} className="h-8 w-8 text-muted-foreground hover:text-destructive" aria-label={kind === "trigger" ? "Quitar disparador" : "Eliminar paso"}>
            <Trash2 size={15} />
          </Button>
        )}
        <Button variant="ghost" size="icon" onClick={onClose} className="h-8 w-8" aria-label="Cerrar panel">
          <X size={16} />
        </Button>
      </div>
      <div className="flex-1 overflow-y-auto p-4">{children}</div>
    </aside>
  );
};

export { VariablePicker };
