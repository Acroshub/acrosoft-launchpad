import { useState, useEffect, useRef } from "react";
import { useStaffPermissions } from "@/hooks/useAuth";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Code, Copy, Check, Globe, Clock, Calendar, ArrowLeft, Link2, Loader2, Trash2, CheckCircle2, Unlink, Bell, ShieldAlert, ChevronRight, ChevronLeft } from "lucide-react";
import { useCreateCalendarConfig, useUpdateCalendarConfig, useDeleteCalendarConfig, useForms, useCreateForm, useBusinessProfile } from "@/hooks/useCrmData";
import type { CrmCalendarConfig as CalendarData } from "@/lib/supabase";
import { toast } from "sonner";
import DeleteConfirmDialog from "@/components/shared/DeleteConfirmDialog";
import PublicViewLinkCard from "./PublicViewLinkCard";
import WeeklySchedulePicker, { WeeklySchedule, DEFAULT_WEEKLY_SCHEDULE } from "@/components/shared/WeeklySchedulePicker";
import ReminderRulesEditor, { ReminderRule } from "@/components/shared/ReminderRulesEditor";

// ─── Helpers ──────────────────────────────────────────────────────────────────

const KEY_MAP: Record<string, string> = {
  mon: "Lun", tue: "Mar", wed: "Mié", thu: "Jue", fri: "Vie", sat: "Sáb", sun: "Dom",
};

const numToAmPm = (h: number): string => {
  if (h === 0) return "12:00 AM";
  if (h < 12) return `${h}:00 AM`;
  if (h === 12) return "12:00 PM";
  return `${h - 12}:00 PM`;
};

const normalizeAvail = (raw: any): WeeklySchedule => {
  if (!raw || typeof raw !== "object") return DEFAULT_WEEKLY_SCHEDULE;
  if ("Lun" in raw) return raw as WeeklySchedule;
  const result: WeeklySchedule = { ...DEFAULT_WEEKLY_SCHEDULE };
  for (const [k, v] of Object.entries(raw as Record<string, any>)) {
    const day = KEY_MAP[k];
    if (!day) continue;
    if (v?.slots) {
      result[day] = {
        open: v.active ?? false,
        slots: (v.slots as { start: number; end: number }[]).map((s) => ({
          from: numToAmPm(s.start ?? 9),
          to: numToAmPm(s.end ?? 18),
        })),
      };
    } else if (v?.start != null) {
      result[day] = {
        open: v.active ?? false,
        slots: [{ from: numToAmPm(v.start), to: numToAmPm(v.end) }],
      };
    }
  }
  return result;
};

const BASIC_FORM_NAME = "Formulario Básico de Calendario";

// ─── Field helper ─────────────────────────────────────────────────────────────

const Field = ({ label, children }: { label: string; children: React.ReactNode }) => (
  <div className="space-y-1.5">
    <label className="text-xs font-medium text-muted-foreground">{label}</label>
    {children}
  </div>
);

// ─── Component ────────────────────────────────────────────────────────────────

interface Props {
  onBack: () => void;
  /** null = creating new calendar; CalendarData = editing existing */
  existingCalendar: CalendarData | null;
  /** Called with the id of the newly created calendar (only on create, not edit) */
  onCreated?: (id: string) => void;
  /** Called when Google Calendar connection is updated */
  onGoogleConnected?: () => void;
  /** Jump directly to this sidebar section when opening an existing calendar */
  initialSection?: "general" | "horarios" | "integraciones" | "enlace" | "notificaciones";
}

const CrmCalendarConfig = ({ onBack, existingCalendar, onCreated, onGoogleConnected, initialSection }: Props) => {
  const { can, canItem } = useStaffPermissions();
  const canEditReminders = can("recordatorios", "create");
  const { data: forms = [] } = useForms();
  const { data: businessProfile } = useBusinessProfile();
  const createConfig = useCreateCalendarConfig();
  const updateConfig = useUpdateCalendarConfig();
  const deleteConfig = useDeleteCalendarConfig();
  const createForm   = useCreateForm();
  const [showDeleteDialog, setShowDeleteDialog] = useState(false);
  type Section = "general" | "horarios" | "integraciones" | "enlace" | "notificaciones" | "avanzado";
  const [activeSection, setActiveSection] = useState<Section>(
    initialSection && existingCalendar ? initialSection : "general"
  );

  const isNew = existingCalendar === null;

  const [name, setName]                   = useState("");
  const [description, setDescription]     = useState("");
  const [duration, setDuration]           = useState<15 | 30 | 60>(30);
  const [bufferTime, setBufferTime]       = useState(0);
  const [linkedFormId, setLinkedFormId]   = useState<string | null>(null);
  const [availability, setAvailability]   = useState<WeeklySchedule>(DEFAULT_WEEKLY_SCHEDULE);
  const [reminderRules, setReminderRules] = useState<ReminderRule[]>([]);
  const [timezone, setTimezone]               = useState(() => Intl.DateTimeFormat().resolvedOptions().timeZone);
  // For new calendars, inherit business profile timezone once it loads
  useEffect(() => {
    if (isNew && businessProfile?.timezone) setTimezone(businessProfile.timezone);
  }, [isNew, businessProfile?.timezone]);
  const [minAdvanceHours, setMinAdvanceHours] = useState(1);
  const [maxFutureDays, setMaxFutureDays]     = useState(60);
  const [embedTab, setEmbedTab]           = useState<"iframe" | "js">("iframe");
  const [copied, setCopied]               = useState(false);
  const [saving, setSaving]               = useState(false);
  const [pixelId, setPixelId]             = useState("");
  const [useFormPixel, setUseFormPixel]   = useState(false);
  const [mobileShowContent, setMobileShowContent] = useState(!!initialSection && !!existingCalendar);
  const [autoSaveStatus, setAutoSaveStatus] = useState<"idle" | "saving" | "saved">("idle");

  // Skip 2 fires: initial mount (empty state) + populate effect re-render
  const autoSaveSkips = useRef(2);
  const autoSaveTimer   = useRef<ReturnType<typeof setTimeout>>();
  const updateConfigRef = useRef(updateConfig);
  updateConfigRef.current = updateConfig;
  const formsRef = useRef(forms);
  formsRef.current = forms;

  // Populate form when editing an existing calendar
  useEffect(() => {
    if (existingCalendar) {
      setName(existingCalendar.name ?? "");
      setDescription(existingCalendar.description ?? "");
      {
        const raw = existingCalendar.duration_min ?? 30;
        setDuration(raw === 15 || raw === 60 ? raw : 30);
      }
      setBufferTime(existingCalendar.buffer_min ?? 10);
      setLinkedFormId(existingCalendar.linked_form_id ?? null);
      setAvailability(normalizeAvail(existingCalendar.availability));
      setReminderRules((existingCalendar.reminder_rules as unknown as ReminderRule[] | null) ?? []);
      setTimezone(existingCalendar.timezone ?? Intl.DateTimeFormat().resolvedOptions().timeZone);
      setMinAdvanceHours(existingCalendar.min_advance_hours ?? 1);
      setMaxFutureDays(existingCalendar.max_future_days ?? 60);
      setPixelId(existingCalendar.facebook_pixel_id ?? "");
    }
  }, [existingCalendar]);

  // Auto-save for existing calendars (debounce 800ms)
  useEffect(() => {
    if (isNew) return;
    if (autoSaveSkips.current > 0) { autoSaveSkips.current--; return; }
    clearTimeout(autoSaveTimer.current);
    setAutoSaveStatus("saving");
    autoSaveTimer.current = setTimeout(async () => {
      try {
        const linkedForm = formsRef.current.find(f => f.id === linkedFormId);
        const fbPixel = useFormPixel && linkedForm?.facebook_pixel_id
          ? linkedForm.facebook_pixel_id
          : pixelId.replace(/\D/g, "") || null;
        await updateConfigRef.current.mutateAsync({
          id: existingCalendar!.id,
          name: name.trim() || "Sin nombre",
          description: description || null,
          duration_min: duration,
          buffer_min: bufferTime,
          timezone,
          min_advance_hours: minAdvanceHours,
          max_future_days: maxFutureDays,
          linked_form_id: linkedFormId,
          availability,
          schedule_interval: duration,
          reminder_rules: reminderRules as unknown as any,
          facebook_pixel_id: fbPixel,
        });
        setAutoSaveStatus("saved");
        setTimeout(() => setAutoSaveStatus("idle"), 2000);
      } catch {
        setAutoSaveStatus("idle");
      }
    }, 800);
    return () => clearTimeout(autoSaveTimer.current);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [name, description, duration, bufferTime, linkedFormId, availability, timezone, minAdvanceHours, maxFutureDays, pixelId, useFormPixel, reminderRules]);

  const calendarUid = existingCalendar?.id ?? "";
  const makeIframe = (lang: "es" | "en") => calendarUid
    ? `<iframe\n  src="${window.location.origin}/book/${calendarUid}?lang=${lang}"\n  width="100%"\n  height="700"\n  frameborder="0"\n  style="border:none;border-radius:12px;"\n></iframe>`
    : "";
  const makeJs = (lang: "es" | "en") => calendarUid
    ? `<div id="acrosoft-cal-${calendarUid}-${lang}"></div>\n<script>\n  (function(){\n    var i=document.createElement('iframe');\n    i.src='${window.location.origin}/book/${calendarUid}?lang=${lang}';\n    i.width='100%';i.height='700';i.frameBorder='0';\n    i.style.borderRadius='12px';\n    document.getElementById('acrosoft-cal-${calendarUid}-${lang}').appendChild(i);\n  })();\n</script>`
    : "";
  const iframeCodeEs = makeIframe("es");
  const iframeCodeEn = makeIframe("en");
  const jsCodeEs = makeJs("es");
  const jsCodeEn = makeJs("en");
  const activeCodeEs = embedTab === "iframe" ? iframeCodeEs : jsCodeEs;
  const activeCodeEn = embedTab === "iframe" ? iframeCodeEn : jsCodeEn;

  const handleCopy = () => {
    navigator.clipboard.writeText(activeCodeEs + "\n\n" + activeCodeEn);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const resolveFormId = async (): Promise<string | null> => {
    if (linkedFormId) return linkedFormId;
    // Reusar el formulario básico existente (por flag, no por nombre)
    const existing = forms.find((f) => f.is_basic_form);
    if (existing) {
      setLinkedFormId(existing.id);
      toast.info("Se vinculó el formulario básico existente al calendario");
      return existing.id;
    }
    const basicForm = await createForm.mutateAsync({
      name: BASIC_FORM_NAME,
      fields: [
        { id: "field_name",  type: "text",  label: "Nombre",             required: true },
        { id: "field_email", type: "email", label: "Correo electrónico", required: true },
      ],
      submit_label: "Confirmar reserva",
      success_action: "popup",
      success_message: "¡Tu cita ha sido agendada!",
      success_image: "icon",
      redirect_url: null,
      slug: null,
      is_basic_form: true,
    });
    setLinkedFormId(basicForm.id);
    toast.info("Se creó un formulario básico vinculado al calendario");
    return basicForm.id;
  };

  const handleSave = async () => {
    if (!name.trim()) {
      toast.error("El nombre del calendario es obligatorio");
      return;
    }
    setSaving(true);
    try {
      const formId = await resolveFormId();
      const payload = {
        name: name.trim(),
        description: description || null,
        duration_min: duration,
        buffer_min: bufferTime,
        timezone,
        min_advance_hours: minAdvanceHours,
        max_future_days: maxFutureDays,
        linked_form_id: formId,
        availability,
        schedule_interval: duration,
        reminder_rules: reminderRules as unknown as any,
        facebook_pixel_id: (() => {
          const linkedForm = forms.find(f => f.id === formId);
          if (useFormPixel && linkedForm?.facebook_pixel_id) return linkedForm.facebook_pixel_id;
          return pixelId.replace(/\D/g, "") || null;
        })(),
      };

      if (isNew) {
        const created = await createConfig.mutateAsync(payload);
        onCreated?.(created.id);
      } else {
        await updateConfig.mutateAsync({ id: existingCalendar!.id, ...payload });
      }
      toast.success(isNew ? "Calendario creado" : "Configuración guardada");
      if (isNew) onBack(); // return to calendar view after creating
    } catch {
      toast.error("Error al guardar configuración");
    } finally {
      setSaving(false);
    }
  };

  const handleRulesChange = (newRules: ReminderRule[]) => {
    setReminderRules(newRules);
  };

  const handleConfirmDelete = async () => {
    if (!existingCalendar) return;
    try {
      await deleteConfig.mutateAsync(existingCalendar.id);
      toast.success("Calendario eliminado");
      onBack();
    } catch {
      toast.error("Error al eliminar el calendario");
    } finally {
      setShowDeleteDialog(false);
    }
  };

  // ── Sidebar nav items ────────────────────────────────────────────────────────
  type NavItem = { id: Section; label: string; desc: string; icon: React.ElementType; onlyEdit?: boolean };
  const navItems: NavItem[] = [
    { id: "general",        label: "General",         desc: "Nombre, duración y formulario",   icon: Calendar },
    { id: "horarios",       label: "Disponibilidad",  desc: "Días y horarios de atención",      icon: Clock },
    { id: "integraciones",  label: "Integraciones",   desc: "Google Calendar y sincronización", icon: Link2,       onlyEdit: true },
    { id: "enlace",         label: "Enlace & Embed",  desc: "Reservas, solo lectura e iFrame",             icon: Globe,       onlyEdit: true },
    { id: "notificaciones", label: "Notificaciones",  desc: "Recordatorios automáticos",        icon: Bell,        onlyEdit: true },
    { id: "avanzado",       label: "Avanzado",        desc: "Zona de peligro",                  icon: ShieldAlert, onlyEdit: true },
  ];
  const visibleNav = navItems.filter(n => !n.onlyEdit || !isNew);

  // Google handlers (defined once, used in integraciones section)
  const isConnected = !!(existingCalendar?.google_token);
  const googleCalendarId = existingCalendar?.google_calendar_id as string | undefined;
  const clientId = import.meta.env.VITE_GOOGLE_CLIENT_ID;
  const [connecting, setConnecting] = useState(false);

  // Reset connecting once the parent actualiza el calendario con el token
  useEffect(() => {
    if (isConnected) setConnecting(false);
  }, [isConnected]);

  const handleConnect = () => {
    if (!calendarUid || !clientId) {
      toast.error("Configura VITE_GOOGLE_CLIENT_ID en las variables de entorno.");
      return;
    }
    const canonicalOrigin = window.location.origin.replace(/^(https?:\/\/)www\./, "$1");
    const redirectUri = `${canonicalOrigin}/oauth/google-calendar`;
    const scope = "https://www.googleapis.com/auth/calendar.events https://www.googleapis.com/auth/calendar.readonly";
    const csrf = crypto.randomUUID();
    localStorage.setItem("google_oauth_csrf", csrf);
    const state = `${csrf}:${calendarUid}`;
    const url = `https://accounts.google.com/o/oauth2/v2/auth?client_id=${encodeURIComponent(clientId)}&redirect_uri=${encodeURIComponent(redirectUri)}&response_type=code&scope=${encodeURIComponent(scope)}&access_type=offline&prompt=consent&state=${encodeURIComponent(state)}`;
    const popup = window.open(url, "google-oauth", "width=500,height=750,scrollbars=yes");
    setConnecting(true);
    const timer = setInterval(() => {
      if (popup?.closed) { clearInterval(timer); onGoogleConnected?.(); }
    }, 800);
  };

  const handleDisconnect = async () => {
    const { error } = await (await import("@/lib/supabase")).supabase
      .from("crm_calendar_config")
      .update({ google_token: null, google_calendar_id: null })
      .eq("id", calendarUid);
    if (error) { toast.error("Error al desconectar"); return; }
    toast.success("Google Calendar desconectado");
    onGoogleConnected?.();
  };

  return (
    <>
    <DeleteConfirmDialog
      open={showDeleteDialog}
      onOpenChange={setShowDeleteDialog}
      onConfirm={handleConfirmDelete}
      isPending={deleteConfig.isPending}
      description="Se eliminará este calendario permanentemente. Las citas existentes no se verán afectadas."
    />
    <div className="space-y-6">
      {/* Header */}
      <div>
        <button
          onClick={onBack}
          className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground hover:text-foreground mb-3 transition-colors"
        >
          <ArrowLeft size={12} />
          Volver al calendario
        </button>
        <div className="flex items-start justify-between gap-4">
          <div>
            <h1 className="text-xl font-semibold">
              {isNew ? "Nuevo Calendario" : "Configuración del Calendario"}
            </h1>
            <p className="text-sm text-muted-foreground mt-0.5">
              {isNew ? "Completa los datos para comenzar a recibir citas" : name || "Personaliza cómo los clientes agendan contigo"}
            </p>
          </div>
          {!isNew && autoSaveStatus !== "idle" && (
            <span className="text-xs text-muted-foreground flex items-center gap-1.5 shrink-0 self-start mt-1">
              {autoSaveStatus === "saving" ? (
                <><Loader2 size={11} className="animate-spin" />Guardando...</>
              ) : (
                <><span className="text-green-500 font-semibold">✓</span> Guardado</>
              )}
            </span>
          )}
        </div>
      </div>

      {/* Mobile: iOS Settings menu */}
      <div className={`lg:hidden ${mobileShowContent ? "hidden" : ""}`}>
        <div className="bg-card border rounded-2xl overflow-hidden">
          {visibleNav.map(({ id, label, desc, icon: Icon }, index) => (
            <button
              key={id}
              onClick={() => { setActiveSection(id); setMobileShowContent(true); }}
              className={`w-full flex items-center gap-3.5 px-4 py-4 text-left transition-colors hover:bg-secondary/40 ${index < visibleNav.length - 1 ? "border-b border-border/60" : ""}`}
            >
              <div className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${activeSection === id ? "bg-primary/10" : "bg-secondary"}`}>
                <Icon size={16} className={activeSection === id ? "text-primary" : "text-muted-foreground"} />
              </div>
              <div className="flex-1 min-w-0">
                <p className={`text-sm font-semibold ${activeSection === id ? "text-primary" : "text-foreground"}`}>{label}</p>
                <p className="text-xs text-muted-foreground mt-0.5">{desc}</p>
              </div>
              <ChevronRight size={15} className="text-muted-foreground/30 shrink-0" />
            </button>
          ))}
        </div>
      </div>

      {/* Desktop sidebar + Content (also mobile content when mobileShowContent) */}
      <div className={`${mobileShowContent ? "flex flex-col" : "hidden lg:flex"} lg:flex-row gap-6 items-start`}>
        {/* Desktop sidebar */}
        <nav className="hidden lg:block lg:w-48 shrink-0">
          <div className="flex flex-col gap-0.5">
            {visibleNav.map((item) => {
              const Icon = item.icon;
              const active = activeSection === item.id;
              return (
                <button
                  key={item.id}
                  onClick={() => setActiveSection(item.id)}
                  className={`flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-sm font-medium transition-all w-full text-left ${
                    active
                      ? "bg-primary/8 text-primary border-l-2 border-primary"
                      : "text-muted-foreground hover:text-foreground hover:bg-secondary/80"
                  }`}
                >
                  <Icon size={15} />
                  {item.label}
                </button>
              );
            })}
          </div>
        </nav>

        {/* Content */}
        <div className="flex-1 min-w-0 w-full space-y-0">
          {/* Mobile back button */}
          <button
            onClick={() => setMobileShowContent(false)}
            className="lg:hidden flex items-center gap-1.5 text-sm font-medium text-primary mb-4 transition-colors"
          >
            <ChevronLeft size={16} />
            {isNew ? "Nuevo Calendario" : "Calendario"}
            <span className="text-muted-foreground/50 font-normal ml-0.5">· {visibleNav.find(n => n.id === activeSection)?.label}</span>
          </button>

          {/* ── General ── */}
          {activeSection === "general" && (
            <div className="bg-card border rounded-2xl p-6 space-y-5">
              <div className="flex items-center gap-2 mb-1">
                <Calendar size={15} className="text-muted-foreground" />
                <h2 className="text-sm font-semibold">Información general</h2>
              </div>

              <Field label="Nombre del calendario *">
                <Input
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className={`h-10 text-base md:text-sm ${!name.trim() ? "border-destructive/50 focus-visible:ring-destructive/30" : ""}`}
                  placeholder="Ej: Consultas Iniciales"
                />
              </Field>

              <Field label="Descripción breve">
                <Input
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  className="h-10 text-base md:text-sm"
                  placeholder="Ej: Consulta inicial sin costo"
                />
              </Field>

              <Field label="Formulario vinculado">
                <select
                  value={linkedFormId ?? ""}
                  onChange={(e) => { setLinkedFormId(e.target.value || null); setUseFormPixel(false); }}
                  className="flex h-10 w-full items-center justify-between rounded-md border border-input bg-background px-3 py-2 text-base md:text-sm focus:outline-none focus:ring-2 focus:ring-ring appearance-none"
                >
                  <option value="">Sin formulario (se creará uno básico)</option>
                  {forms.map(f => (
                    <option key={f.id} value={f.id}>{f.name}</option>
                  ))}
                </select>
              </Field>

              {(() => {
                const linkedForm = forms.find(f => f.id === linkedFormId);
                const formPixel = linkedForm?.facebook_pixel_id ?? null;
                return (
                  <Field label="Pixel de Facebook (opcional)">
                    {formPixel && (
                      <label className="flex items-center gap-2 mb-2 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={useFormPixel}
                          onChange={(e) => setUseFormPixel(e.target.checked)}
                          className="rounded border-input"
                        />
                        <span className="text-xs text-muted-foreground">
                          Usar pixel del formulario vinculado
                          <span className="ml-1 font-mono text-[11px] text-foreground/60">({formPixel})</span>
                        </span>
                      </label>
                    )}
                    {!useFormPixel && (
                      <Input
                        value={pixelId}
                        onChange={(e) => setPixelId(e.target.value)}
                        placeholder="Ej: 1234567890123456"
                        className="h-10 text-base md:text-sm font-mono"
                      />
                    )}
                    <p className="text-[10px] text-muted-foreground mt-1">
                      Se activa ViewContent al cargar el calendario y Lead al confirmar una cita.
                    </p>
                  </Field>
                );
              })()}

              <Field label="Zona horaria del negocio">
                <select
                  value={timezone}
                  onChange={(e) => setTimezone(e.target.value)}
                  className="flex h-10 w-full items-center justify-between rounded-md border border-input bg-background px-3 py-2 text-base md:text-sm focus:outline-none focus:ring-2 focus:ring-ring appearance-none"
                >
                  {((Intl as any).supportedValuesOf?.("timeZone") ?? ["America/La_Paz"]).map((tz: string) => (
                    <option key={tz} value={tz}>{tz.replace(/_/g, " ")}</option>
                  ))}
                </select>
                <p className="text-[10px] text-muted-foreground mt-1">
                  Los horarios del calendario se interpretan en esta zona horaria.
                </p>
              </Field>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <Field label="Duración de cada cita">
                  <select
                    value={duration}
                    onChange={(e) => setDuration(Number(e.target.value) as 15 | 30 | 60)}
                    className="h-10 rounded-xl border border-input bg-background px-3 text-base md:text-sm w-full focus:outline-none focus:ring-2 focus:ring-primary/20"
                  >
                    <option value={15}>15 min</option>
                    <option value={30}>30 min</option>
                    <option value={60}>60 min</option>
                  </select>
                  <p className="text-[10px] text-muted-foreground mt-1">
                    Cada cita dura este tiempo y la grilla arranca un slot cada este intervalo.
                  </p>
                </Field>
                <Field label="Tiempo entre citas (min)">
                  <Input
                    type="number"
                    min={0}
                    value={bufferTime}
                    onChange={(e) => setBufferTime(Number(e.target.value))}
                    className="h-10 text-base md:text-sm"
                  />
                  <p className="text-[10px] text-muted-foreground mt-1">
                    Margen adicional entre citas consecutivas.
                  </p>
                </Field>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <Field label="Anticipación mínima (hs)">
                  <Input
                    type="number"
                    min={0}
                    value={minAdvanceHours}
                    onChange={(e) => setMinAdvanceHours(Number(e.target.value))}
                    className="h-10 text-base md:text-sm"
                  />
                  <p className="text-[10px] text-muted-foreground mt-1">
                    Horas mínimas antes de una cita para poder reservarla.
                  </p>
                </Field>
                <Field label="Disponibilidad futura (días)">
                  <Input
                    type="number"
                    min={1}
                    value={maxFutureDays}
                    onChange={(e) => setMaxFutureDays(Number(e.target.value))}
                    className="h-10 text-base md:text-sm"
                  />
                  <p className="text-[10px] text-muted-foreground mt-1">
                    Cuántos días hacia adelante se pueden ver en el calendario.
                  </p>
                </Field>
              </div>

              {isNew && (
                <Button
                  onClick={handleSave}
                  disabled={saving}
                  className="w-full rounded-xl h-10 font-medium text-sm mt-2"
                >
                  {saving ? <Loader2 size={14} className="animate-spin mr-2" /> : null}
                  Crear Calendario
                </Button>
              )}

            </div>
          )}

          {/* ── Disponibilidad ── */}
          {activeSection === "horarios" && (
            <div className="bg-card border rounded-2xl p-6 space-y-4">
              <div className="flex items-center gap-2">
                <Clock size={15} className="text-muted-foreground" />
                <h2 className="text-sm font-semibold">Disponibilidad semanal</h2>
              </div>
              <p className="text-xs text-muted-foreground -mt-1">
                Define qué días y horarios están disponibles para reservas públicas.
              </p>
              <WeeklySchedulePicker
                value={availability}
                onChange={setAvailability}
                isEditing={true}
                interval={duration}
              />
            </div>
          )}

          {/* ── Integraciones ── */}
          {activeSection === "integraciones" && !isNew && (
            <div className="bg-card border rounded-2xl p-6 space-y-5">
              <div className="flex items-center gap-2">
                <Link2 size={15} className="text-muted-foreground" />
                <h2 className="text-sm font-semibold">Integraciones Externas</h2>
              </div>
              <div className={`p-5 rounded-2xl border transition-all ${isConnected ? "bg-green-50 border-green-200 dark:bg-green-950/20 dark:border-green-800" : "bg-secondary/10"}`}>
                <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
                  <div className="flex items-start gap-4 flex-1">
                    <div className="w-12 h-12 rounded-xl bg-white border flex items-center justify-center p-2 shadow-sm shrink-0">
                      <img
                        src="https://www.gstatic.com/images/branding/product/1x/calendar_2020q4_48dp.png"
                        alt="Google Calendar"
                        className="w-full h-full object-contain"
                      />
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <p className="text-sm font-bold text-foreground">Google Calendar</p>
                        {isConnected && (
                          <span className="flex items-center gap-1 text-[10px] font-semibold text-green-600 bg-green-100 dark:bg-green-900/40 px-2 py-0.5 rounded-full">
                            <CheckCircle2 size={10} /> Conectado
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-muted-foreground mt-1">
                        {isConnected
                          ? googleCalendarId
                            ? `Sincronizando a: ${googleCalendarId}`
                            : "Conectado pero no hay calendario seleccionado. Reconecta para elegir uno."
                          : "Sincroniza tus citas y evita duplicidad automáticamente en tiempo real."}
                      </p>
                    </div>
                  </div>
                  <div className="flex gap-2 sm:shrink-0">
                    {isConnected ? (
                      <>
                        <Button onClick={handleConnect} disabled={connecting} variant="outline" size="sm" className="text-xs flex-1 sm:flex-none gap-1.5">
                          {connecting && <Loader2 size={11} className="animate-spin" />}
                          Cambiar
                        </Button>
                        <Button variant="outline" size="sm" onClick={handleDisconnect} disabled={connecting} className="text-xs text-muted-foreground gap-1.5 flex-1 sm:flex-none">
                          <Unlink size={13} /> Desconectar
                        </Button>
                      </>
                    ) : (
                      <Button onClick={handleConnect} disabled={connecting} className="w-full sm:w-auto h-10 px-6 rounded-lg text-sm font-bold bg-primary hover:bg-primary/90 text-white shadow-md gap-2">
                        {connecting
                          ? <><Loader2 size={14} className="animate-spin" /> Conectando…</>
                          : "Conectar cuenta"
                        }
                      </Button>
                    )}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* ── Enlace & Embed ── */}
          {activeSection === "enlace" && !isNew && (
            <div className="space-y-5">
              {/* URL pública */}
              <div className="bg-card border rounded-2xl p-6 space-y-3">
                <div className="flex items-center gap-2">
                  <Globe size={15} className="text-muted-foreground" />
                  <h2 className="text-sm font-semibold">URL pública del calendario</h2>
                </div>
                <p className="text-xs text-muted-foreground">
                  Comparte el enlace del idioma que necesites. Ambos apuntan al mismo calendario.
                </p>
                {(["es", "en"] as const).map((lang) => {
                  const url = calendarUid ? `${window.location.origin}/book/${calendarUid}?lang=${lang}` : "";
                  return (
                    <div key={lang} className="space-y-1">
                      <p className="text-[10px] font-semibold text-muted-foreground uppercase tracking-wide">
                        {lang === "es" ? "🇪🇸 Español" : "🇺🇸 English"}
                      </p>
                      <div className="flex items-center gap-2 bg-secondary/40 border rounded-xl px-4 py-3">
                        <a href={url} target="_blank" rel="noreferrer" className="text-sm font-medium text-primary hover:underline truncate flex-1">
                          {url}
                        </a>
                        <button
                          onClick={() => { navigator.clipboard.writeText(url); toast.success("URL copiada"); }}
                          className="flex items-center gap-1.5 text-[11px] font-medium border rounded-lg px-3 py-1.5 bg-background hover:bg-secondary transition-all shrink-0"
                        >
                          <Copy size={12} /> Copiar
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>

              <PublicViewLinkCard
                calendarId={existingCalendar!.id}
                token={existingCalendar!.public_view_token ?? null}
                canEdit={canItem("calendarios", existingCalendar!.id, "edit")}
              />

              {/* Embed */}
              <div className="bg-card border rounded-2xl p-6 space-y-4">
                <div className="flex items-center gap-2">
                  <Code size={15} className="text-muted-foreground" />
                  <h2 className="text-sm font-semibold">Incrustar en tu sitio web</h2>
                </div>
                <p className="text-[11px] text-muted-foreground -mt-1">
                  Elige el tipo de código e incorpóralo donde quieras en tu sitio.
                </p>
                <div className="flex gap-2">
                  {(["iframe", "js"] as const).map((tab) => (
                    <button
                      key={tab}
                      onClick={() => setEmbedTab(tab)}
                      className={`px-4 py-2 rounded-lg text-xs font-semibold border transition-all ${
                        embedTab === tab ? "bg-primary text-white border-primary" : "border-border text-muted-foreground hover:text-foreground"
                      }`}
                    >
                      {tab === "iframe" ? "iFrame" : "JavaScript"}
                    </button>
                  ))}
                </div>
                <p className="text-xs text-muted-foreground">
                  {embedTab === "iframe"
                    ? "Copia y pega el código del idioma que necesites. Ambos apuntan al mismo calendario."
                    : "Ideal si quieres mayor control sobre el estilo y comportamiento del calendario."}
                </p>
                <div className="space-y-3">
                  {(["es", "en"] as const).map((lang) => {
                    const code = lang === "es" ? activeCodeEs : activeCodeEn;
                    return (
                      <div key={lang} className="space-y-1">
                        <p className="text-[11px] font-semibold text-muted-foreground uppercase tracking-wide">
                          {lang === "es" ? "🇪🇸 Español" : "🇺🇸 English"}
                        </p>
                        <div className="relative">
                          <pre className="bg-secondary/40 border rounded-xl p-4 pr-20 text-xs font-mono text-foreground overflow-x-auto leading-relaxed whitespace-pre">
                            {code}
                          </pre>
                          <button
                            onClick={() => { navigator.clipboard.writeText(code); setCopied(true); setTimeout(() => setCopied(false), 2000); }}
                            className="absolute top-3 right-3 flex items-center gap-1.5 text-[11px] font-medium border rounded-lg px-3 py-1.5 bg-background hover:bg-secondary transition-all"
                          >
                            {copied ? <Check size={12} /> : <Copy size={12} />}
                            {copied ? "Copiado" : "Copiar"}
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {/* ── Avanzado ── */}
          {activeSection === "avanzado" && !isNew && (
            <div className="bg-card border rounded-2xl p-6 space-y-5">
              <div className="flex items-center gap-2">
                <ShieldAlert size={15} className="text-muted-foreground" />
                <h2 className="text-sm font-semibold">Zona de peligro</h2>
              </div>
              <div className="border border-destructive/30 rounded-xl p-5 bg-destructive/5 space-y-3">
                <p className="text-sm font-medium text-destructive">Eliminar este calendario</p>
                <p className="text-xs text-muted-foreground">
                  Esta acción es permanente. El calendario y su configuración serán eliminados. Las citas existentes no se verán afectadas.
                </p>
                <Button
                  variant="destructive"
                  size="sm"
                  onClick={() => setShowDeleteDialog(true)}
                  className="gap-1.5"
                >
                  <Trash2 size={13} /> Eliminar calendario
                </Button>
              </div>
            </div>
          )}

          {/* ── Notificaciones ── */}
          {activeSection === "notificaciones" && !isNew && (
            <div className="bg-card border rounded-2xl p-6 space-y-4">
              <div className="flex items-center gap-2">
                <Bell size={15} className="text-muted-foreground" />
                <h2 className="text-sm font-semibold">Notificaciones automáticas</h2>
              </div>
              <p className="text-xs text-muted-foreground -mt-2">
                Se enviarán automáticamente antes o después de cada cita agendada en este calendario.
              </p>
              {canEditReminders ? (
                <>
                  <ReminderRulesEditor rules={reminderRules} onChange={handleRulesChange} />
                  {isNew && (
                    <p className="text-xs text-muted-foreground">Las notificaciones se guardarán al crear el calendario.</p>
                  )}
                </>
              ) : (
                <p className="text-xs text-muted-foreground">No tienes permiso para editar notificaciones.</p>
              )}
            </div>
          )}

        </div>
      </div>
    </div>
    </>
  );
};

export default CrmCalendarConfig;
