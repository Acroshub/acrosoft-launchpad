import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { User, Mail, Phone, Loader2, Lock } from "lucide-react";
import { useBusinessProfile, useUpsertBusinessProfile, useUpdateStaff } from "@/hooks/useCrmData";
import { useStaffPermissions, useCurrentUser } from "@/hooks/useAuth";
import { useAccount } from "@/hooks/accountContext";
import { toast } from "sonner";
import { supabase } from "@/lib/supabase";
import type { CrmBusinessProfile, CrmStaff } from "@/lib/supabase";
import { validateEmail } from "@/lib/validators";
import { SectionCard, EditableField, PhoneEditableField } from "@/components/shared/BusinessFormFields";
import { Button } from "@/components/ui/button";

const StaffAccountView = ({
  staff, canEdit, onUpdate,
}: {
  staff: CrmStaff;
  canEdit: boolean;
  onUpdate: (updates: { name?: string; description?: string | null }) => Promise<void>;
}) => (
  <SectionCard title="Información Personal" subtitle="Tus datos de perfil" icon={User} className="max-w-lg">
    <div className="space-y-4">
      <EditableField label="Nombre completo" value={staff.name} icon={User} readOnly={!canEdit} onSave={val => onUpdate({ name: val })} />
      <EditableField label="Email" value={staff.email} icon={Mail} readOnly onSave={() => Promise.resolve()} />
      <EditableField label="Cargo / Rol" value={staff.description ?? ""} readOnly={!canEdit} onSave={val => onUpdate({ description: val || null })} placeholder="Ej: Asesor de ventas" />
    </div>
  </SectionCard>
);

const OwnerAccountView = ({
  profile, update,
}: {
  profile: CrmBusinessProfile | null;
  update: (data: Partial<CrmBusinessProfile>) => Promise<void>;
}) => (
  <SectionCard title="Información Personal" subtitle="Tus datos de perfil y contacto" icon={User} className="max-w-lg">
    <div className="space-y-4">
      <div className="grid sm:grid-cols-2 gap-4">
        <EditableField label="Nombre" value={profile?.first_name || ""} icon={User} onSave={val => update({ first_name: val })} placeholder="Tu nombre" />
        <EditableField label="Apellido" value={profile?.last_name || ""} onSave={val => update({ last_name: val })} placeholder="Tu apellido" />
      </div>
      <EditableField label="Email de contacto" value={profile?.contact_email || ""} icon={Mail} onSave={val => update({ contact_email: val })} validate={validateEmail} placeholder="contacto@ejemplo.com" />
      <PhoneEditableField label="Teléfono" value={profile?.contact_phone || ""} icon={Phone} onSave={val => update({ contact_phone: val })} />
      <EditableField label="Rol / Cargo" value={profile?.role || ""} onSave={val => update({ role: val })} placeholder="Ej: CEO, Director" />
    </div>
  </SectionCard>
);

/** Restablece la contraseña de `email`: el enlace le llega a esa persona, no a quien pulsa el botón. */
const SecurityCard = ({
  email, forSubaccount = false,
}: { email: string | null | undefined; forSubaccount?: boolean }) => {
  const [sending, setSending] = useState(false);

  const handleReset = async () => {
    if (!email) {
      toast.error(forSubaccount ? "No se encontró el correo de esta subcuenta" : "No se encontró un correo asociado a tu cuenta");
      return;
    }
    setSending(true);
    try {
      const { data, error } = await supabase.functions.invoke("reset-password", { body: { email } });
      if (error) throw error;
      if (data?.error) throw new Error(data.error);
      toast.success(forSubaccount
        ? `Enviamos un correo a ${email} para restablecer la contraseña de la subcuenta`
        : `Te enviamos un correo a ${email} para restablecer tu contraseña`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "No se pudo enviar el correo. Intenta de nuevo en unos minutos.");
    } finally {
      setSending(false);
    }
  };

  return (
    <SectionCard
      title="Seguridad"
      subtitle={forSubaccount ? "Acceso a la subcuenta" : "Acceso a tu cuenta"}
      icon={Lock}
      className="max-w-lg"
    >
      <div className="flex items-center justify-between gap-4">
        <p className="text-xs text-muted-foreground">
          {forSubaccount
            ? `Enviaremos un enlace al correo de la subcuenta (${email ?? "sin correo"}) para elegir una contraseña nueva.`
            : `Te enviaremos un enlace a tu correo (${email ?? "sin correo"}) para elegir una contraseña nueva.`}
        </p>
        <Button variant="outline" onClick={handleReset} disabled={sending || !email} className="rounded-xl gap-2 shrink-0">
          {sending && <Loader2 size={14} className="animate-spin" />}
          Restablecer Contraseña
        </Button>
      </div>
    </SectionCard>
  );
};

/** Correo con el que entra el dueño de la subcuenta (solo lo puede leer el superadmin que la creó). */
const useSubaccountEmail = (accountId: string | undefined, enabled: boolean) =>
  useQuery({
    queryKey: ["crm_subaccount_email", accountId],
    enabled: enabled && !!accountId,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("crm_client_accounts")
        .select("client_email")
        .eq("client_user_id", accountId!)
        .is("deleted_at", null)
        .maybeSingle();
      if (error) throw error;
      return (data?.client_email as string | null) ?? null;
    },
  });

const CrmMyAccount = () => {
  const { isStaff, staffRecord, can } = useStaffPermissions();
  const { user }                      = useCurrentUser();
  const { data: profile, isLoading }  = useBusinessProfile();
  const upsertProfile                 = useUpsertBusinessProfile();
  const updateStaff                   = useUpdateStaff();
  const accountCtx                    = useAccount();
  // Solo el superadmin que entra a una subcuenta (no el staff) ve y gestiona los datos de su dueño.
  const inSubaccountAsAdmin           = accountCtx?.account.role === "agency_admin" && !isStaff;
  const { data: subaccountEmail }     = useSubaccountEmail(accountCtx?.account.id, inSubaccountAsAdmin);

  const handleUpdate = async (updates: Partial<CrmBusinessProfile>) => {
    await upsertProfile.mutateAsync(updates);
  };

  const handleUpdateStaff = async (updates: { name?: string; description?: string | null }) => {
    if (!staffRecord) return;
    await updateStaff.mutateAsync({ id: staffRecord.id, ...updates });
    accountCtx?.patchStaff(updates);
    toast.success("Información actualizada");
  };

  if (isLoading) {
    return (
      <div className="flex items-center justify-center p-24">
        <Loader2 size={22} className="animate-spin text-muted-foreground" />
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {inSubaccountAsAdmin ? (
        <>
          <p className="text-sm text-muted-foreground max-w-lg">
            Estás viendo los datos de la cuenta <span className="font-semibold text-foreground">{accountCtx!.account.name}</span>.
          </p>
          <OwnerAccountView profile={profile} update={handleUpdate} />
        </>
      ) : isStaff && staffRecord
        ? <StaffAccountView staff={staffRecord} canEdit={can("mi_negocio_personal", "edit")} onUpdate={handleUpdateStaff} />
        : <OwnerAccountView profile={profile} update={handleUpdate} />
      }

      {/* Mirando como staff, el enlace iría al correo del superadmin: no se ofrece */}
      {!accountCtx?.viewingAs && !(user?.coAdmin && !inSubaccountAsAdmin) && (
        <SecurityCard
          email={inSubaccountAsAdmin ? subaccountEmail : user?.email}
          forSubaccount={inSubaccountAsAdmin}
        />
      )}
    </div>
  );
};

export default CrmMyAccount;
