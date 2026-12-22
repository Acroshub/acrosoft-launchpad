import { useState } from "react";
import { KeyRound, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useActivateSaasClient, useSaasAccess, useSetSaasPaused, useUpdateSaasNotes } from "@/hooks/useCrmData";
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
  isSuperAdmin,
  compact = false,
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
  isSuperAdmin: boolean;
  compact?: boolean;
}) => {
  const { data: saasAccess, isLoading, isError } = useSaasAccess(contactId);
  const activateSaas  = useActivateSaasClient();
  const setPaused     = useSetSaasPaused();
  const saveNotes     = useUpdateSaasNotes();

  const [modalOpen, setModalOpen]     = useState(false);
  const [notes, setNotes]             = useState<string>("");
  const [loginMethod, setLoginMethod] = useState<LoginMethod>("email");
  const [withCalendar, setWithCalendar] = useState(true);
  const [timezone, setTimezone]         = useState("");

  const canUseEmail = !!contactEmail?.trim();
  const canUsePhone = isLoginPhone(contactPhone);
  const needsMethod = !saasAccess && !hasAccount;

  const openModal = () => {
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
            : "Acceso SaaS activado.",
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

  const togglePaused = async (paused: boolean) => {
    try {
      await setPaused.mutateAsync({ contact_id: contactId, paused });
      toast.success(paused ? "Acceso pausado" : "Acceso reactivado");
    } catch {
      toast.error(paused ? "No se pudo pausar el acceso" : "No se pudo reactivar el acceso");
    }
  };

  const handleSaveNotes = async () => {
    try {
      await saveNotes.mutateAsync({ contact_id: contactId, notes: notes.trim() || null });
      setModalOpen(false);
    } catch {
      toast.error("No se pudieron guardar las notas");
    }
  };

  if (!isSuperAdmin) return null;
  if (isLoading || isError) return null;

  const paused = saasAccess?.status === "suspended";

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
            <span className={`text-[10px] font-semibold px-2 py-0.5 rounded-full border ${paused ? "bg-orange-50 text-orange-700 border-orange-200" : "bg-emerald-50 text-emerald-700 border-emerald-200"}`}>
              {paused ? "Pausado" : "Activo"}
            </span>
          </div>
          <button onClick={openModal} className="text-[10px] text-muted-foreground hover:text-primary underline underline-offset-2 transition-colors">
            Notas
          </button>
        </div>

        {saasAccess.notes && (
          <p className="text-[11px] text-muted-foreground italic line-clamp-2">{saasAccess.notes}</p>
        )}

        {/* Único lugar donde se pausa o reactiva la cuenta: siempre a mano. */}
        <button
          onClick={() => togglePaused(!paused)}
          disabled={setPaused.isPending}
          className={`w-full h-8 rounded-lg text-xs font-medium border transition-colors flex items-center justify-center gap-1.5 disabled:opacity-60 ${paused ? "border-emerald-300 text-emerald-700 hover:bg-emerald-50" : "border-orange-200 text-orange-600 hover:bg-orange-50"}`}
        >
          {setPaused.isPending && <Loader2 size={11} className="animate-spin" />}
          {paused ? "Reactivar acceso" : "Pausar acceso"}
        </button>
      </div>
      )}

      <SaasActivationModal
        isEditing={!!saasAccess}
        open={modalOpen}
        onOpenChange={setModalOpen}
        contactName={contactName}
        notes={notes} setNotes={setNotes}
        onConfirm={saasAccess ? handleSaveNotes : handleActivate}
        isPending={activateSaas.isPending || saveNotes.isPending}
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
  open, onOpenChange, contactName,
  notes, setNotes, onConfirm, isPending, access,
}: {
  isEditing?: boolean;
  open: boolean;
  onOpenChange: (v: boolean) => void;
  contactName: string;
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
        <DialogTitle>{isEditing ? "Notas del acceso SaaS" : "Habilitar SaaS"}</DialogTitle>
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
          {isEditing ? "Guardar" : "Habilitar acceso"}
        </Button>
      </DialogFooter>
    </DialogContent>
  </Dialog>
);

export default SaasAccessPanel;
