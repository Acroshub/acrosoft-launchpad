import { useState } from "react";
import { KeyRound, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useActivateSaasClient, useSaasAccess, useUpdateSaasAccess } from "@/hooks/useCrmData";
import type { CrmService } from "@/lib/supabase";
import { US_TIMEZONES, type TimezoneGuess } from "@/lib/usTimezone";
import { isBsuid } from "@/lib/wa-recipient";

type LoginMethod = "email" | "phone";

/** Misma regla que el servidor (_shared/saas-account.ts): entre 7 y 15 dígitos y no un identificador de WhatsApp. */
const isLoginPhone = (phone: string | null): boolean => {
  if (!phone || isBsuid(phone.trim()) || /[a-z]/i.test(phone)) return false;
  const digits = phone.replace(/\D/g, "").length;
  return digits >= 7 && digits <= 15;
};

const LoginOption = ({ value, title, detail, contact, missing, selected, onSelect }: {
  value: LoginMethod; title: string; detail: string; contact: string | null; missing: string;
  selected: LoginMethod; onSelect: (v: LoginMethod) => void;
}) => {
  const checked = selected === value && !!contact;
  return (
    <label className={`flex items-start gap-2.5 rounded-xl border p-3 transition-colors ${checked ? "border-primary bg-primary/5" : ""} ${contact ? "cursor-pointer" : "opacity-50"}`}>
      <input
        type="radio" name="saas-login-method" className="mt-1" aria-label={title}
        checked={checked} disabled={!contact} onChange={() => onSelect(value)}
      />
      <span className="min-w-0 space-y-0.5">
        <span className="block text-sm font-medium">{title}</span>
        <span className="block break-all text-xs text-foreground">{contact ?? missing}</span>
        <span className="block text-[11px] text-muted-foreground">{detail}</span>
      </span>
    </label>
  );
};

// ─── B18-1 · Panel de Acceso SaaS ────────────────────────────────────────────
/** De dónde salió la zona propuesta, o por qué hay que elegirla. */
const TimezoneNote = ({ guess, selected }: { guess: TimezoneGuess | null; selected: string }) => {
  const [style, message] = !guess
    ? ["text-amber-700", "No pude saber su ubicación en «Onboarding Acros»: elige la zona."]
    : selected !== guess.timezone
      ? ["text-amber-700", `Cambiada a mano. Su onboarding indica otra zona (${guess.reason}).`]
      : guess.unsure
        ? ["text-amber-700", `Según su onboarding (${guess.reason}). Ese estado tiene dos zonas: confírmala.`]
        : ["text-emerald-700", `Según su onboarding (${guess.reason}).`];
  return <p className={`text-[11px] font-medium ${style}`}>{message}</p>;
};

const SaasAccessPanel = ({
  contactId,
  contactName,
  contactEmail,
  contactPhone,
  hasAccount,
  hasOnboardingSchedule,
  timezoneGuess,
  planServices,
  isSuperAdmin,
  compact = false,
  extraAction,
}: {
  contactId: string;
  contactName: string;
  contactEmail: string | null;
  contactPhone: string | null;
  /** Ya existe su cuenta de cliente: habilitar solo activa el acceso, sin elegir cómo entra. */
  hasAccount: boolean;
  /** Llenó el horario en «Onboarding Acros»: con ese se arma su calendario. */
  hasOnboardingSchedule: boolean;
  /** Zona horaria según la ubicación de su onboarding; null = hay que elegirla. */
  timezoneGuess: TimezoneGuess | null;
  planServices: CrmService[];
  isSuperAdmin: boolean;
  compact?: boolean;
  /** Acción adicional del panel (decide por sí misma si se muestra). */
  extraAction?: React.ReactNode;
}) => {
  const { data: saasAccess, isLoading, isError } = useSaasAccess(contactId);
  const activateSaas  = useActivateSaasClient();
  const updateAccess  = useUpdateSaasAccess();

  const [modalOpen, setModalOpen]     = useState(false);
  const [planId, setPlanId]           = useState<string>("");
  const [startsAt, setStartsAt]       = useState<string>(new Date().toISOString().split("T")[0]);
  const [noExpiry, setNoExpiry]       = useState(true);
  const [expiresAt, setExpiresAt]     = useState<string>("");
  const [notes, setNotes]             = useState<string>("");
  const [loginMethod, setLoginMethod] = useState<LoginMethod>("email");
  const [withCalendar, setWithCalendar] = useState(true);
  const [timezone, setTimezone]         = useState("");

  const canUseEmail = !!contactEmail?.trim();
  const canUsePhone = isLoginPhone(contactPhone);
  const needsMethod = !saasAccess && !hasAccount;

  const openModal = () => {
    setPlanId(saasAccess?.plan_id ?? "");
    setStartsAt(saasAccess?.starts_at ?? new Date().toISOString().split("T")[0]);
    setNoExpiry(!saasAccess?.expires_at);
    setExpiresAt(saasAccess?.expires_at ?? "");
    setNotes(saasAccess?.notes ?? "");
    setLoginMethod(canUseEmail ? "email" : "phone");
    setWithCalendar(true);
    setTimezone(timezoneGuess?.timezone ?? "");
    setModalOpen(true);
  };

  const handleActivate = async () => {
    try {
      const result = await activateSaas.mutateAsync({
        contact_id: contactId,
        plan_id: planId || null,
        starts_at: startsAt,
        expires_at: noExpiry ? null : expiresAt || null,
        notes: notes.trim() || null,
        ...(needsMethod ? { login_method: loginMethod } : {}),
        ...(needsMethod && withCalendar ? { calendar: { timezone } } : {}),
      });
      const calendarNote = result.calendar_slug
        ? {
            description: [
              `Calendario: ${window.location.origin}/book/${result.calendar_slug}`,
              result.calendar_password ? `Contraseña del link público: ${result.calendar_password}` : null,
              result.automations_created ? `${result.automations_created} automatizaciones creadas` : null,
            ].filter(Boolean).join(" · "),
            duration: 20000,
          }
        : undefined;
      if (result.phone_login_ready === false) {
        toast.warning("SaaS habilitado, pero ese número está repetido en otras cuentas: no sirve para iniciar sesión.", calendarNote);
      } else if (result.phone_login_ready) {
        toast.success("SaaS habilitado con su número. No se le envió nada al cliente.", calendarNote);
      } else {
        toast.success(
          result.is_new_user
            ? "Acceso SaaS activado. Se envió invitación por email al cliente."
            : "Acceso SaaS actualizado correctamente.",
          calendarNote,
        );
      }
      if (result.calendar_ready === false) {
        toast.warning("No se creó el calendario. Créalo desde su CRM con «Acceder al CRM».");
      } else if (result.calendar_ready && !result.calendar_password) {
        toast.warning("No se activó el link público del calendario. Actívalo en su Calendario › Enlace.");
      }
      if (result.calendar_ready !== undefined && result.automations_created === 0) {
        toast.warning("No se crearon las automatizaciones de citas. Revisa Comunicaciones en su cuenta.");
      }
      setModalOpen(false);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Error al activar");
    }
  };

  const handleSuspend = async () => {
    try {
      await updateAccess.mutateAsync({ contact_id: contactId, status: "suspended" });
      toast.success("Acceso suspendido");
    } catch {
      toast.error("Error al suspender");
    }
  };

  const handleReactivate = async () => {
    try {
      await updateAccess.mutateAsync({ contact_id: contactId, status: "active" });
      toast.success("Acceso reactivado");
    } catch {
      toast.error("Error al reactivar");
    }
  };

  if (!isSuperAdmin) return null;
  if (isLoading || isError) return null;

  const today = new Date().toISOString().split("T")[0];
  const isExpired = !!(saasAccess?.expires_at && saasAccess.expires_at < today);
  // Suspendido manda sobre vencido: si el acceso ya se cortó a mano hay que verlo como "Suspendido",
  // no como "Vencido" (que además dejaba la cuenta bloqueada sin ninguna señal en pantalla).
  const effectiveStatus = saasAccess
    ? saasAccess.status === "suspended" ? "suspended" : isExpired ? "expired" : saasAccess.status
    : null;

  const statusLabel: Record<string, string> = {
    active: "Activo", suspended: "Suspendido", expired: "Vencido",
  };
  const statusStyle: Record<string, string> = {
    active:    "bg-emerald-50 text-emerald-700 border-emerald-200",
    suspended: "bg-orange-50 text-orange-700 border-orange-200",
    expired:   "bg-secondary text-muted-foreground border-border",
  };

  return (
    <>
      {!saasAccess ? (
        <button
          onClick={openModal}
          className="flex min-h-9 w-full items-center justify-center gap-1.5 rounded-xl border border-amber-300 bg-amber-50/60 px-3 py-2 text-xs font-semibold text-amber-800 transition-colors hover:bg-amber-100"
        >
          <KeyRound size={13} className="shrink-0" />
          Habilitar SaaS
        </button>
      ) : (
      <div className={`border rounded-xl p-3 space-y-2 bg-amber-50/40 border-amber-200/80 ${compact ? "text-[11px]" : ""}`}>
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="text-[10px] uppercase tracking-widest text-amber-700/70 font-semibold">Acceso SaaS</span>
            {effectiveStatus && (
              <span className={`text-[10px] font-semibold px-2 py-0.5 rounded-full border ${statusStyle[effectiveStatus]}`}>
                {statusLabel[effectiveStatus]}
              </span>
            )}
          </div>
          {effectiveStatus !== "suspended" && (
            <button onClick={openModal} className="text-[10px] text-muted-foreground hover:text-primary underline underline-offset-2 transition-colors">
              Editar
            </button>
          )}
        </div>

        {saasAccess.plan && (
          <p className="text-[11px] text-muted-foreground">
            Plan: <span className="font-medium text-foreground">{saasAccess.plan.name}</span>
          </p>
        )}

        {(saasAccess.starts_at || saasAccess.expires_at) && (
          <p className="text-[11px] text-muted-foreground">
            {saasAccess.starts_at && <>Desde <span className="font-medium text-foreground">{saasAccess.starts_at}</span></>}
            {saasAccess.expires_at && <> · Hasta <span className="font-medium text-foreground">{saasAccess.expires_at}</span></>}
            {!saasAccess.expires_at && <> · <span className="text-emerald-600">Sin vencimiento</span></>}
          </p>
        )}

        {saasAccess.notes && (
          <p className="text-[11px] text-muted-foreground italic line-clamp-2">{saasAccess.notes}</p>
        )}

        <div className="flex flex-col gap-1.5 pt-0.5">
          {extraAction}
          {/* Suspender también cuando está vencido: un plan vencido no corta nada por sí solo, hay
              que suspenderlo. Antes el botón solo salía con el acceso al día, y un vencido ofrecía
              únicamente "Reactivar" (que no hace nada porque ya está activo). */}
          {saasAccess.status === "active" && (
            <button
              onClick={handleSuspend}
              disabled={updateAccess.isPending}
              className="w-full h-7 rounded-lg text-[11px] font-medium border border-orange-200 text-orange-600 hover:bg-orange-50 transition-colors"
            >
              Suspender acceso
            </button>
          )}
          {saasAccess.status === "suspended" && (
            <button
              onClick={handleReactivate}
              disabled={updateAccess.isPending}
              className="w-full h-8 rounded-lg text-xs font-medium border border-emerald-300 text-emerald-700 hover:bg-emerald-50 transition-colors flex items-center justify-center gap-1.5"
            >
              {updateAccess.isPending ? <Loader2 size={11} className="animate-spin" /> : null}
              Reactivar acceso
            </button>
          )}
        </div>
      </div>
      )}

      <SaasActivationModal
        isEditing={!!saasAccess}
        open={modalOpen}
        onOpenChange={setModalOpen}
        contactName={contactName}
        planServices={planServices}
        planId={planId} setPlanId={setPlanId}
        startsAt={startsAt} setStartsAt={setStartsAt}
        noExpiry={noExpiry} setNoExpiry={setNoExpiry}
        expiresAt={expiresAt} setExpiresAt={setExpiresAt}
        notes={notes} setNotes={setNotes}
        onConfirm={handleActivate}
        isPending={activateSaas.isPending}
        access={needsMethod ? {
          method: loginMethod, setMethod: setLoginMethod,
          email: canUseEmail ? contactEmail : null, phone: canUsePhone ? contactPhone : null,
          withCalendar, setWithCalendar, timezone, setTimezone, timezoneGuess, hasOnboardingSchedule,
        } : null}
      />
    </>
  );
};

const SaasActivationModal = ({
  isEditing = false,
  open, onOpenChange, contactName, planServices,
  planId, setPlanId, startsAt, setStartsAt,
  noExpiry, setNoExpiry, expiresAt, setExpiresAt,
  notes, setNotes, onConfirm, isPending, access,
}: {
  isEditing?: boolean;
  open: boolean;
  onOpenChange: (v: boolean) => void;
  contactName: string;
  planServices: CrmService[];
  planId: string; setPlanId: (v: string) => void;
  startsAt: string; setStartsAt: (v: string) => void;
  noExpiry: boolean; setNoExpiry: (v: boolean) => void;
  expiresAt: string; setExpiresAt: (v: string) => void;
  notes: string; setNotes: (v: string) => void;
  onConfirm: () => void;
  isPending: boolean;
  /** Solo al crear la cuenta: cómo va a entrar el cliente. */
  access: {
    method: LoginMethod; setMethod: (v: LoginMethod) => void; email: string | null; phone: string | null;
    withCalendar: boolean; setWithCalendar: (v: boolean) => void; timezone: string; setTimezone: (v: string) => void;
    hasOnboardingSchedule: boolean; timezoneGuess: TimezoneGuess | null;
  } | null;
}) => (
  <Dialog open={open} onOpenChange={onOpenChange}>
    <DialogContent className="max-w-sm max-h-[90vh] overflow-y-auto">
      <DialogHeader>
        <DialogTitle>{isEditing ? "Editar Acceso SaaS" : "Habilitar SaaS"}</DialogTitle>
        <p className="text-sm text-muted-foreground">{contactName}</p>
      </DialogHeader>
      <div className="space-y-4 py-1">
        {access && (
          <fieldset className="space-y-1.5">
            <legend className="mb-1.5 text-xs font-medium text-muted-foreground uppercase tracking-widest">Cómo va a entrar</legend>
            <LoginOption
              value="phone" title="Solo con su número" selected={access.method} onSelect={access.setMethod}
              contact={access.phone} missing="La ficha no tiene un teléfono válido"
              detail="No se le envía nada. Entras tú con «Acceder al CRM»; él todavía no tiene contraseña."
            />
            <LoginOption
              value="email" title="Invitación por email" selected={access.method} onSelect={access.setMethod}
              contact={access.email} missing="La ficha no tiene email"
              detail="Recibe un correo para crear su contraseña."
            />
          </fieldset>
        )}
        {access && access[access.method] && (
          <div className="space-y-2">
            <label className="flex items-start gap-2.5 cursor-pointer">
              <input
                type="checkbox" className="mt-1 rounded" aria-label="Crear su calendario de reservas"
                checked={access.withCalendar} onChange={(e) => access.setWithCalendar(e.target.checked)}
              />
              <span className="space-y-0.5">
                <span className="block text-sm font-medium">Crear su calendario de reservas</span>
                <span className="block text-[11px] text-muted-foreground">
                  En inglés, con su formulario y el consentimiento de SMS. Se reserva con 12 horas de anticipación y hasta 4 días a futuro.
                </span>
                <span className={`block text-[11px] font-medium ${access.hasOnboardingSchedule ? "text-emerald-700" : "text-amber-700"}`}>
                  {access.hasOnboardingSchedule
                    ? "Horario: el que puso en «Onboarding Acros»."
                    : "No encontré su horario de «Onboarding Acros»: queda lunes a viernes de 9:00 AM a 6:00 PM."}
                </span>
              </span>
            </label>
            {access.withCalendar && (
              <div className="space-y-1">
                <select
                  aria-label="Zona horaria del calendario"
                  value={access.timezone}
                  onChange={(e) => access.setTimezone(e.target.value)}
                  className="w-full h-9 rounded-xl border bg-background px-3 text-base md:text-sm focus:outline-none focus:ring-2 focus:ring-primary/20"
                >
                  <option value="" disabled>Elige la zona horaria…</option>
                  {US_TIMEZONES.map((z) => <option key={z.value} value={z.value}>{z.label}</option>)}
                </select>
                <TimezoneNote guess={access.timezoneGuess} selected={access.timezone} />
              </div>
            )}
          </div>
        )}
        <div className="space-y-1.5">
          <label className="text-xs font-medium text-muted-foreground uppercase tracking-widest">Plan</label>
          <select
            value={planId}
            onChange={(e) => setPlanId(e.target.value)}
            className="w-full h-9 rounded-xl border bg-background px-3 text-base md:text-sm focus:outline-none focus:ring-2 focus:ring-primary/20"
          >
            <option value="">Sin plan específico</option>
            {planServices.map((s) => (
              <option key={s.id} value={s.id}>{s.name}</option>
            ))}
          </select>
        </div>
        <div className="space-y-1.5">
          <label className="text-xs font-medium text-muted-foreground uppercase tracking-widest">Fecha de inicio</label>
          <input
            type="date"
            value={startsAt}
            onChange={(e) => setStartsAt(e.target.value)}
            className="w-full h-9 rounded-xl border bg-background px-3 text-base md:text-sm focus:outline-none focus:ring-2 focus:ring-primary/20"
          />
        </div>
        <div className="space-y-1.5">
          <label className="text-xs font-medium text-muted-foreground uppercase tracking-widest">Vencimiento</label>
          <label className="flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={noExpiry}
              onChange={(e) => setNoExpiry(e.target.checked)}
              className="rounded"
            />
            <span className="text-sm text-muted-foreground">Sin vencimiento</span>
          </label>
          {!noExpiry && (
            <input
              type="date"
              value={expiresAt}
              onChange={(e) => setExpiresAt(e.target.value)}
              min={startsAt}
              className="w-full h-9 rounded-xl border bg-background px-3 text-base md:text-sm focus:outline-none focus:ring-2 focus:ring-primary/20"
            />
          )}
        </div>
        <div className="space-y-1.5">
          <label className="text-xs font-medium text-muted-foreground uppercase tracking-widest">Notas internas</label>
          <textarea
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Notas visibles solo para el admin..."
            rows={3}
            className="w-full rounded-xl border bg-background px-3 py-2 text-base md:text-sm resize-none focus:outline-none focus:ring-2 focus:ring-primary/20"
          />
        </div>
      </div>
      <DialogFooter className="gap-2">
        <Button variant="outline" onClick={() => onOpenChange(false)} className="rounded-xl" disabled={isPending}>
          Cancelar
        </Button>
        <Button
          onClick={onConfirm}
          disabled={isPending || (!!access && (!access[access.method] || (access.withCalendar && !access.timezone)))}
          className="rounded-xl"
        >
          {isPending ? <Loader2 size={13} className="animate-spin mr-1.5" /> : null}
          {isEditing ? "Guardar cambios" : "Habilitar acceso"}
        </Button>
      </DialogFooter>
    </DialogContent>
  </Dialog>
);

export default SaasAccessPanel;
