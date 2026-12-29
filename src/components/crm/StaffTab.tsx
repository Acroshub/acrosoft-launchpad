import { useState } from "react";
import { Loader2, Users, Plus, Trash2, Mail, Phone, Pencil, ToggleLeft, ToggleRight, Eye, EyeOff, Copy, Wand2 } from "lucide-react";
import {
  useStaff, useCreateStaff, useUpdateStaff, useDeleteStaff, useStaffAccess, useStaffItemOptions, useContacts,
} from "@/hooks/useCrmData";
import { useAccountId, useCurrentUser, useIsMainAdmin } from "@/hooks/useAuth";
import { useAccount } from "@/hooks/accountContext";
import { useIsCoAdmin } from "@/hooks/useIsCoAdmin";
import type { CrmStaff, StaffPermission, StaffItemPermission } from "@/lib/supabase";
import type { ItemSection } from "@/lib/permissions";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import PhoneInputField from "@/components/shared/PhoneInput";
import ContactPicker from "@/components/crm/ContactPicker";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { toast } from "sonner";
import DeleteConfirmDialog from "@/components/shared/DeleteConfirmDialog";
import { MIN_STAFF_PASSWORD, generateStaffPassword, staffLoginId, staffPhoneEmail } from "@/lib/staffLogin";

const SUPER_ADMIN_EMAIL = "e.daniel.acero.r@gmail.com";

// ─── Staff helpers ────────────────────────────────────────────────────────────

type PermKey = keyof Pick<
  CrmStaff,
  | "perm_mi_negocio_datos"
  | "perm_mi_negocio_personal"
  | "perm_servicios"
  | "perm_dashboard"
  | "perm_ventas_reporte"
  | "perm_ventas_registrar"
  | "perm_calendarios"
  | "perm_formularios"
  | "perm_contactos"
  | "perm_recordatorios"
  | "perm_agente_ia"
  | "perm_ventas"
  | "perm_rentabilidad"
  | "perm_expandlogy"
>;

type PermSectionDef = { key: PermKey; label: string; actions: (keyof StaffPermission)[]; readLabel?: string };

// Agrupadas en el mismo orden que el menú principal de la izquierda (Crm.tsx: navItems).
const PERM_GROUPS: { label: string; sections: PermSectionDef[]; mainOnly?: boolean }[] = [
  {
    label: "Inicio",
    sections: [
      { key: "perm_dashboard", label: "Inicio", actions: ["read"] },
    ],
  },
  {
    label: "CRM",
    sections: [
      { key: "perm_contactos",   label: "Contactos",   actions: ["read", "edit", "create", "delete"] },
      { key: "perm_calendarios", label: "Calendarios", actions: ["read", "edit", "create", "delete"] },
      { key: "perm_formularios", label: "Formularios", actions: ["read", "edit", "create", "delete"] },
    ],
  },
  {
    // Solo en la cuenta principal. «Mostrar» da acceso completo a la sección.
    label: "Finanzas",
    mainOnly: true,
    sections: [
      { key: "perm_ventas",       label: "Ventas",       actions: ["read"], readLabel: "Mostrar" },
      { key: "perm_rentabilidad", label: "Rentabilidad", actions: ["read"], readLabel: "Mostrar" },
      { key: "perm_expandlogy",   label: "Expandlogy",   actions: ["read"], readLabel: "Mostrar" },
    ],
  },
  {
    label: "Otros",
    sections: [
      { key: "perm_mi_negocio_datos", label: "Mi Negocio — Datos del negocio", actions: ["read", "edit"] },
      { key: "perm_recordatorios",    label: "Recordatorios",                 actions: ["read", "create"] },
    ],
  },
];

const DEFAULT_PERMS = (): Pick<CrmStaff,
  "perm_mi_negocio_datos" | "perm_mi_negocio_personal" | "perm_servicios" |
  "perm_dashboard" | "perm_ventas_reporte" | "perm_ventas_registrar" | "perm_calendarios" | "perm_formularios" |
  "perm_contactos" | "perm_recordatorios" | "perm_agente_ia" |
  "perm_ventas" | "perm_rentabilidad" | "perm_expandlogy"
> => ({
  perm_mi_negocio_datos:    { read: true,  edit: false },
  perm_mi_negocio_personal: { read: true,  edit: true  }, // always on — staff can always see/edit their own info
  perm_servicios:           { read: true,  edit: false, create: false, delete: false },
  perm_dashboard:           { read: false },
  perm_ventas_reporte:      { read: false, edit: false, create: false, delete: false },
  perm_ventas_registrar:    { read: false, edit: false, create: false, delete: false },
  perm_calendarios:         { read: false, edit: false, create: false, delete: false },
  perm_formularios:         { read: false, edit: false, create: false, delete: false },
  perm_contactos:           { read: false, edit: false, create: false, delete: false },
  perm_recordatorios:       { read: false, create: false },
  perm_agente_ia:           { read: false, edit: false },
  perm_ventas:              { read: false },
  perm_rentabilidad:        { read: false },
  perm_expandlogy:          { read: false },
});

// ─── Permission Matrix ────────────────────────────────────────────────────────

type ItemPerms = Record<string, StaffItemPermission>

const ITEM_SECTION_KEYS = new Set<PermKey>(["perm_calendarios", "perm_formularios"]);

type ItemSectionMode = "none" | "ver_todos" | "admin_todos" | "seleccionar";

function getItemMode(perm: StaffPermission, items: ItemPerms | null): ItemSectionMode {
  if (items !== null) return "seleccionar";
  if (!perm.read) return "none";
  if (perm.edit) return "admin_todos";
  return "ver_todos";
}

const ITEM_MODE_LABELS: { id: ItemSectionMode; label: string }[] = [
  { id: "ver_todos",   label: "Ver Todos" },
  { id: "admin_todos", label: "Administrar Todos" },
  { id: "seleccionar", label: "Seleccionar" },
];

const PermMatrix = ({
  perms,
  onChange,
  itemData,
  onItemData,
  isMain,
}: {
  isMain: boolean;
  perms: ReturnType<typeof DEFAULT_PERMS>;
  /** Con `item`, los ítems de esa sección cambian en la misma actualización que los permisos. */
  onChange: (perms: ReturnType<typeof DEFAULT_PERMS>, item?: { section: ItemSection; items: ItemPerms | null }) => void;
  itemData: Record<ItemSection, { items: ItemPerms | null; available: { id: string; name: string }[] }>;
  onItemData: (section: ItemSection, items: ItemPerms | null) => void;
}) => {
  // El acceso a Expandlogy solo lo reparte el superadmin de verdad
  const isCoAdmin = useIsCoAdmin();
  const toggleRead = (key: PermKey) => {
    const current = perms[key] as StaffPermission;
    const updated = current.read
      ? (Object.fromEntries(Object.keys(current).map((k) => [k, false])) as StaffPermission)
      : { ...current, read: true };
    onChange({ ...perms, [key]: updated });
  };

  const toggleAdmin = (key: PermKey, adminActions: (keyof StaffPermission)[]) => {
    const current = perms[key] as StaffPermission;
    const allOn = adminActions.every((a) => !!current[a]);
    const patch = Object.fromEntries(adminActions.map((a) => [a, !allOn]));
    const updated: StaffPermission = allOn
      ? { ...current, ...patch }
      : { ...current, read: true, ...patch };
    onChange({ ...perms, [key]: updated });
  };

  const setItemMode = (section: ItemSection, mode: ItemSectionMode) => {
    const key = `perm_${section}` as PermKey;
    const current = getItemMode(perms[key] as StaffPermission, itemData[section].items);
    // Clicking the active mode toggles it off → "none"
    const next = current === mode ? "none" : mode;
    // Permisos e ítems en UNA sola actualización: dos llamadas seguidas partían del mismo estado viejo y la
    // segunda borraba la primera («Ver Todos» / «Administrar Todos» no quedaban marcados).
    const sectionPerm: Record<ItemSectionMode, StaffPermission> = {
      none:        { read: false, edit: false, create: false, delete: false },
      ver_todos:   { read: true,  edit: false, create: false, delete: false },
      admin_todos: { read: true,  edit: true,  create: true,  delete: true  },
      seleccionar: { read: true,  edit: false, create: false, delete: false },
    };
    onChange(
      { ...perms, [key]: sectionPerm[next] },
      { section, items: next === "seleccionar" ? (itemData[section].items ?? {}) : null },
    );
  };

  const toggleItemRead = (section: ItemSection, id: string) => {
    const current = itemData[section].items ?? {};
    const perm = current[id];
    if (perm?.read) {
      const next = { ...current };
      delete next[id];
      onItemData(section, next);
    } else {
      onItemData(section, { ...current, [id]: { read: true, edit: false } });
    }
  };

  const toggleItemEdit = (section: ItemSection, id: string) => {
    const current = itemData[section].items ?? {};
    const perm = current[id] ?? { read: false, edit: false };
    onItemData(section, { ...current, [id]: { read: true, edit: !perm.edit } });
  };

  const renderSection = (section: PermSectionDef) => {
        const perm = perms[section.key] as StaffPermission;
        const adminActions = section.actions.filter((a) => a !== "read") as (keyof StaffPermission)[];
        const isRead  = !!perm.read;
        const isAdmin = adminActions.length > 0 && adminActions.every((a) => !!perm[a]);

        // Item-expandable sections
        if (ITEM_SECTION_KEYS.has(section.key)) {
          const sectionName = section.key.replace("perm_", "") as ItemSection;
          const { items, available } = itemData[sectionName];
          const mode = getItemMode(perm, items);
          return (
            <div key={section.key} className="px-3 py-2 rounded-xl hover:bg-secondary/30 transition-colors">
              <div className="flex items-center gap-3">
                <span className="text-xs text-foreground flex-1 min-w-0">{section.label}</span>
                <div className="flex items-center gap-1 shrink-0">
                  {ITEM_MODE_LABELS.map(({ id, label }) => {
                    // "Ver Todos" also lights up when "Administrar Todos" is active
                    const active = mode === id || (id === "ver_todos" && mode === "admin_todos");
                    return (
                      <button
                        key={id}
                        type="button"
                        onClick={() => setItemMode(sectionName, id)}
                        className={`text-[10px] font-semibold px-2 py-0.5 rounded-full border transition-all ${
                          active
                            ? "bg-primary text-primary-foreground border-primary"
                            : "border-border text-muted-foreground hover:border-primary/40"
                        }`}
                      >
                        {label}
                      </button>
                    );
                  })}
                </div>
              </div>
              {mode === "seleccionar" && (
                <div className="mt-2 ml-2 space-y-0.5 border-l pl-3">
                  {available.length === 0 ? (
                    <p className="text-[10px] text-muted-foreground/50 py-1">No hay ítems creados aún.</p>
                  ) : (
                  <>
                  {Object.keys(items ?? {}).filter(id => (items ?? {})[id]?.read).length === 0 && (
                    <p className="text-[10px] text-amber-500/80 py-0.5">Sin selección = sin acceso a ningún ítem.</p>
                  )}
                  {available.map((item) => {
                    const ip = (items ?? {})[item.id];
                    const itemRead = !!ip?.read || !!ip?.edit;
                    const itemEdit = !!ip?.edit;
                    return (
                      <div key={item.id} className="flex items-center gap-2 py-0.5">
                        <span className="text-xs text-foreground/80 flex-1 min-w-0 truncate">{item.name}</span>
                        <button type="button" onClick={() => toggleItemRead(sectionName, item.id)}
                          className={`text-[10px] font-semibold px-2 py-0.5 rounded-full border transition-all ${itemRead ? "bg-primary text-primary-foreground border-primary" : "border-border text-muted-foreground hover:border-primary/40"}`}>
                          Ver
                        </button>
                        <button type="button" onClick={() => toggleItemEdit(sectionName, item.id)}
                          className={`text-[10px] font-semibold px-2 py-0.5 rounded-full border transition-all ${itemEdit ? "bg-primary text-primary-foreground border-primary" : "border-border text-muted-foreground hover:border-primary/40"}`}>
                          Admin
                        </button>
                      </div>
                    );
                  })}
                  </>
                  )}
                </div>
              )}
            </div>
          );
        }

        // Simple sections
        return (
          <div key={section.key} className="flex items-center gap-3 px-3 py-2 rounded-xl hover:bg-secondary/30 transition-colors">
            <span className="text-xs text-foreground flex-1 min-w-0">{section.label}</span>
            <div className="flex items-center gap-1.5 shrink-0">
              <button type="button" onClick={() => toggleRead(section.key)}
                className={`text-[10px] font-semibold px-2.5 py-0.5 rounded-full border transition-all ${isRead ? "bg-primary text-primary-foreground border-primary" : "border-border text-muted-foreground hover:border-primary/40"}`}>
                {section.readLabel ?? "Ver"}
              </button>
              {adminActions.length > 0 && (
                <button type="button" onClick={() => toggleAdmin(section.key, adminActions)}
                  className={`text-[10px] font-semibold px-2.5 py-0.5 rounded-full border transition-all ${isAdmin ? "bg-primary text-primary-foreground border-primary" : "border-border text-muted-foreground hover:border-primary/40"}`}>
                  Administrar
                </button>
              )}
            </div>
          </div>
        );
  };

  return (
    <div className="space-y-3">
      {PERM_GROUPS.filter((g) => isMain || !g.mainOnly).map((group) => (
        <div key={group.label}>
          <p className="text-[10px] font-bold uppercase tracking-widest text-muted-foreground/40 px-3 mb-0.5">
            {group.label}
          </p>
          <div className="space-y-1">
            {group.sections.filter((s) => !(isCoAdmin && s.key === "perm_expandlogy")).map((section) => (
              <div key={section.key}>{renderSection(section)}</div>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
};

// ─── Permisos de una cuenta ───────────────────────────────────────────────────

type AccountPerms = {
  perms: ReturnType<typeof DEFAULT_PERMS>;
  calItems: ItemPerms | null;
  formItems: ItemPerms | null;
};

const permsFrom = (row?: CrmStaff): AccountPerms => {
  const defaults = DEFAULT_PERMS();
  if (!row) return { perms: defaults, calItems: null, formItems: null };
  const perms = Object.fromEntries(
    Object.entries(defaults).map(([key, value]) => [key, row[key as PermKey] ?? value]),
  ) as AccountPerms["perms"];
  return { perms, calItems: row.perm_calendarios_items ?? null, formItems: row.perm_formularios_items ?? null };
};

const toColumns = ({ perms, calItems, formItems }: AccountPerms) => ({
  ...perms,
  perm_calendarios_items: calItems,
  perm_formularios_items: formItems,
  perm_servicios_items: null,
});

const AccountPermissions = ({
  accountId, isMain, value, onChange,
}: {
  accountId: string;
  isMain: boolean;
  value: AccountPerms;
  onChange: (value: AccountPerms) => void;
}) => {
  const { data: options = [] } = useStaffItemOptions(accountId);
  const itemsOf = (kind: ItemSection) => options.filter((o) => o.kind === kind).map(({ id, name }) => ({ id, name }));

  return (
    <PermMatrix
      isMain={isMain}
      perms={value.perms}
      onChange={(perms, item) => onChange({
        ...value,
        perms,
        ...(item ? (item.section === "calendarios" ? { calItems: item.items } : { formItems: item.items }) : {}),
      })}
      itemData={{
        calendarios: { items: value.calItems, available: itemsOf("calendarios") },
        formularios: { items: value.formItems, available: itemsOf("formularios") },
      }}
      onItemData={(section, items) =>
        onChange(section === "calendarios" ? { ...value, calItems: items } : { ...value, formItems: items })}
    />
  );
};

// ─── Formulario ───────────────────────────────────────────────────────────────

type AssignableAccount = { id: string; name: string; isMain: boolean };

type StaffBasics = {
  contact_id: string | null;
  name: string;
  email: string;
  description: string | null;
  phone: string | null;
};

const StaffDialog = ({
  open, onOpenChange, rows, accounts, onSave, isSaving,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  /** Fichas de la persona que se edita (una por cuenta); vacío al agregar */
  rows: CrmStaff[];
  accounts: AssignableAccount[];
  onSave: (basics: StaffBasics, access: Record<string, AccountPerms | null>, password: string) => void;
  isSaving: boolean;
}) => {
  const initial = rows[0];
  const { data: contacts = [] } = useContacts();
  const multi = accounts.length > 1;
  const subaccounts = accounts.filter((a) => !a.isMain);

  const [name, setName]        = useState(initial?.name ?? "");
  const [description, setDesc] = useState(initial?.description ?? "");
  const [phone, setPhone]      = useState(initial?.phone ?? "");
  const [selectedContactId, setSelectedContactId] = useState(initial?.contact_id ?? "");
  const selectedContact = contacts.find((c) => c.id === selectedContactId) ?? null;

  const [access, setAccess] = useState<Record<string, AccountPerms | null>>(() =>
    Object.fromEntries(accounts.map((a) => {
      const row = rows.find((r) => r.owner_user_id === a.id);
      return [a.id, row ? permsFrom(row) : !multi ? permsFrom() : null];
    })));

  const allSubaccounts = subaccounts.every((a) => access[a.id]);
  // Marca o desmarca todas las subcuentas; las ya marcadas conservan sus permisos.
  const toggleAllSubaccounts = (checked: boolean) =>
    setAccess((prev) => ({
      ...prev,
      ...Object.fromEntries(subaccounts.map((a) => [a.id, checked ? prev[a.id] ?? permsFrom() : null])),
    }));

  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  // Se muestra al generarla para que se pueda copiar y pasar al staff.
  const generatePassword = () => {
    setPassword(generateStaffPassword());
    setShowPassword(true);
  };
  const copyPassword = async () => {
    try {
      await navigator.clipboard.writeText(password);
      toast.success("Contraseña copiada");
    } catch {
      toast.error("No se pudo copiar");
    }
  };

  // Con qué entra: el correo del contacto o, si no tiene, su teléfono (con un correo interno detrás).
  const newLoginEmail = selectedContact ? (selectedContact.email?.trim() || staffPhoneEmail(selectedContact.phone)) : null;
  const loginId = initial
    ? staffLoginId({ email: initial.email, phone })
    : selectedContact
      ? (selectedContact.email?.trim()
          ? { kind: "email" as const, value: selectedContact.email.trim() }
          : { kind: "phone" as const, value: selectedContact.phone?.trim() ?? "" })
      : null;
  const hasLogin = rows.some((r) => r.staff_user_id);
  const passwordOk = password.length >= MIN_STAFF_PASSWORD;

  const hasAccess = Object.values(access).some(Boolean);
  const canSubmit = hasAccess && (initial
    ? !!name.trim() && (!password || passwordOk)
    : !!newLoginEmail && passwordOk);

  const handleSubmit = () => {
    if (!canSubmit) return;
    onSave({
      contact_id:  initial ? (initial.contact_id ?? null) : selectedContact!.id,
      name:        initial ? name.trim() : selectedContact!.name,
      email:       initial ? initial.email : newLoginEmail!,
      description: description.trim() || null,
      phone:       initial ? (phone.trim() || null) : selectedContact!.phone,
    }, access, password);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg rounded-2xl max-h-[90vh] flex flex-col">
        <DialogHeader>
          <DialogTitle className="text-base font-semibold">
            {initial ? "Editar Staff" : "Agregar Staff"}
          </DialogTitle>
        </DialogHeader>

        <div className="flex-1 overflow-y-auto space-y-5 py-2 pr-1">
          <div className="space-y-3">
            {!initial ? (
              <div>
                <label className="text-xs font-medium text-muted-foreground mb-1 block">Contacto *</label>
                <ContactPicker
                  contacts={contacts}
                  value={selectedContactId}
                  onChange={setSelectedContactId}
                  placeholder="Buscar contacto por nombre, correo o teléfono..."
                />
                {selectedContact && !newLoginEmail && (
                  <p className="text-[10px] text-destructive mt-1">
                    Este contacto no tiene correo ni teléfono: agrégale uno desde Contactos.
                  </p>
                )}
              </div>
            ) : (
              <>
                <div>
                  <label className="text-xs font-medium text-muted-foreground mb-1 block">Nombre *</label>
                  <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Nombre completo" className="h-9" />
                </div>
              </>
            )}
            {loginId && (initial || newLoginEmail) && (
              <div>
                <label className="text-xs font-medium text-muted-foreground mb-1 block">Usuario para entrar</label>
                <div className="flex items-center gap-2 h-9 px-3 rounded-md border bg-secondary/40 text-sm text-muted-foreground">
                  {loginId.kind === "email" ? <Mail size={13} className="shrink-0" /> : <Phone size={13} className="shrink-0" />}
                  <span className="truncate">{loginId.value || "—"}</span>
                </div>
              </div>
            )}
            <div>
              <label className="text-xs font-medium text-muted-foreground mb-1 block">
                {initial && hasLogin ? "Nueva contraseña" : "Contraseña *"}
              </label>
              <div className="flex gap-2">
                <div className="relative flex-1">
                  <Input
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    type={showPassword ? "text" : "password"}
                    autoComplete="new-password"
                    placeholder={initial && hasLogin ? "Sin cambios" : `Mínimo ${MIN_STAFF_PASSWORD} caracteres`}
                    className="h-9 pr-16 font-mono"
                  />
                  <div className="absolute right-1.5 top-1/2 -translate-y-1/2 flex items-center">
                    {password && (
                      <button
                        type="button"
                        onClick={copyPassword}
                        className="p-1 text-muted-foreground hover:text-foreground"
                        title="Copiar"
                      >
                        <Copy size={14} />
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setShowPassword((v) => !v)}
                      className="p-1 text-muted-foreground hover:text-foreground"
                      title={showPassword ? "Ocultar" : "Mostrar"}
                    >
                      {showPassword ? <EyeOff size={14} /> : <Eye size={14} />}
                    </button>
                  </div>
                </div>
                <Button type="button" variant="outline" onClick={generatePassword} className="h-9 rounded-xl gap-1.5 text-xs shrink-0">
                  <Wand2 size={13} /> Generar
                </Button>
              </div>
              {password && !passwordOk && (
                <p className="text-[10px] text-amber-600 mt-1">Mínimo {MIN_STAFF_PASSWORD} caracteres.</p>
              )}
            </div>
            <div>
              <label className="text-xs font-medium text-muted-foreground mb-1 block">Rol / Cargo</label>
              <Input value={description} onChange={(e) => setDesc(e.target.value)} placeholder="Ej: Asistente, Coordinador..." className="h-9" />
            </div>
            {initial && (
              <div>
                <label className="text-xs font-medium text-muted-foreground mb-1 block">WhatsApp / Teléfono</label>
                <PhoneInputField value={phone} onChange={setPhone} placeholder="71234567" />
              </div>
            )}
          </div>

          <div className="space-y-2">
            <p className="text-xs font-semibold uppercase tracking-widest text-muted-foreground/60">
              {multi ? "Cuentas con acceso y permisos" : "Permisos"}
            </p>
            {multi && subaccounts.length > 1 && (
              <label className="flex items-center gap-2.5 px-3 py-1 cursor-pointer">
                <input
                  type="checkbox"
                  checked={allSubaccounts}
                  onChange={(e) => toggleAllSubaccounts(e.target.checked)}
                  className="h-4 w-4 accent-primary"
                />
                <span className="text-sm font-medium">Todas las subcuentas</span>
              </label>
            )}
            {accounts.map((a) => {
              const value = access[a.id];
              return (
                <div key={a.id} className="border rounded-xl overflow-hidden">
                  {multi && (
                    <label className="flex items-center gap-2.5 px-3 py-2.5 cursor-pointer bg-secondary/30">
                      <input
                        type="checkbox"
                        checked={!!value}
                        onChange={(e) => setAccess({ ...access, [a.id]: e.target.checked ? permsFrom() : null })}
                        className="h-4 w-4 accent-primary"
                      />
                      <span className="text-sm font-medium">{a.name}</span>
                    </label>
                  )}
                  {value && (
                    <AccountPermissions accountId={a.id} isMain={a.isMain} value={value} onChange={(v) => setAccess((prev) => ({ ...prev, [a.id]: v }))} />
                  )}
                </div>
              );
            })}
            {!hasAccess && <p className="text-[11px] text-amber-600">Elige al menos una cuenta.</p>}
          </div>
        </div>

        <DialogFooter className="pt-3 border-t">
          <Button variant="ghost" onClick={() => onOpenChange(false)}>Cancelar</Button>
          <Button onClick={handleSubmit} disabled={!canSubmit || isSaving} className="rounded-xl">
            {isSaving && <Loader2 size={14} className="animate-spin mr-2" />}
            {initial ? "Guardar cambios" : "Agregar staff"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};

// ─── Staff Tab ────────────────────────────────────────────────────────────────

const STATUS_STYLE: Record<CrmStaff["status"], string> = {
  invited:  "bg-yellow-50 text-yellow-700 border-yellow-200",
  active:   "bg-emerald-50 text-emerald-700 border-emerald-200",
  inactive: "bg-secondary text-muted-foreground border-border",
};
const STATUS_LABEL: Record<CrmStaff["status"], string> = {
  invited:  "Sin acceso",
  active:   "Activo",
  inactive: "Inactivo",
};

/** Una persona puede tener una ficha por cuenta: se muestra como un solo miembro. */
const groupByPerson = (rows: CrmStaff[]) => {
  const people = new Map<string, CrmStaff[]>();
  for (const row of rows) {
    const key = row.email.toLowerCase();
    people.set(key, [...(people.get(key) ?? []), row]);
  }
  return [...people.entries()].map(([key, list]) => ({
    key,
    rows: list,
    first: list[0],
    status: (["active", "invited", "inactive"] as const).find((s) => list.some((r) => r.status === s))!,
  }));
};

const StaffTab = () => {
  const accountCtx = useAccount();
  const accountId = useAccountId();
  const isMainAdmin = useIsMainAdmin();
  const { user } = useCurrentUser();
  const isCoAdmin = useIsCoAdmin();
  const isSuperAdminUser = user?.email === SUPER_ADMIN_EMAIL;

  // Desde su cuenta principal el superadmin reparte accesos a todas; los demás, solo a la suya.
  const accounts: AssignableAccount[] = isMainAdmin && accountCtx
    ? accountCtx.accounts.filter((a) => a.role !== "staff").map(({ id, name, isMain }) => ({ id, name, isMain }))
    : accountId ? [{ id: accountId, name: accountCtx?.account.name ?? "", isMain: isMainAdmin }] : [];
  const agencyView = accounts.length > 1;
  const accountName = (id: string) => accounts.find((a) => a.id === id)?.name ?? "";

  const { data: rows = [], isLoading } = useStaff({ includeAgency: agencyView });
  const people = groupByPerson(rows);

  const createStaff = useCreateStaff();
  const updateStaff = useUpdateStaff();
  const deleteStaff = useDeleteStaff();
  const staffAccess = useStaffAccess();

  const [showCreate, setShowCreate] = useState(false);
  const [editingKey, setEditingKey] = useState<string | null>(null);
  const [deleteKey, setDeleteKey]   = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const editing = people.find((p) => p.key === editingKey);

  const handleSave = async (current: CrmStaff[], basics: StaffBasics, access: Record<string, AccountPerms | null>, password: string) => {
    setSaving(true);
    try {
      // Si el correo ya tenía fichas (en otras cuentas), se completan en vez de duplicarse.
      const existing = current.length ? current : rows.filter((r) => r.email.toLowerCase() === basics.email.toLowerCase());
      const created: CrmStaff[] = [];
      for (const a of accounts) {
        const selected = access[a.id];
        const row = existing.find((r) => r.owner_user_id === a.id);
        if (selected && row) {
          const { name, description, phone } = basics;
          await updateStaff.mutateAsync({ id: row.id, name, description, phone, ...toColumns(selected) });
        } else if (selected) {
          created.push(await createStaff.mutateAsync({ ...basics, ...toColumns(selected), owner_user_id: a.id }));
        } else if (row && current.length) {
          await deleteStaff.mutateAsync({ id: row.id, name: row.name });
        }
      }
      setShowCreate(false);
      setEditingKey(null);

      // Acceso: la ficha nueva (o la existente si cambió la contraseña) queda con usuario y contraseña.
      const target = created[0] ?? (password ? current.find((r) => access[r.owner_user_id]) ?? current[0] : undefined);
      if (!target) {
        toast.success("Staff actualizado");
        return;
      }
      const login = staffLoginId({ email: basics.email, phone: basics.phone }).value;
      try {
        const result = await staffAccess.mutateAsync({ staffId: target.id, password: password || undefined });
        if (result.kept_password) toast.success(`Listo. ${basics.name} ya tenía cuenta propia: entra con su contraseña de siempre.`);
        else if (!current.length) toast.success(`Staff agregado. Entra con ${login} y la contraseña que pusiste.`);
        else toast.success(password ? "Staff actualizado y contraseña cambiada" : "Staff actualizado");
      } catch (e) {
        toast.error(`Se guardó, pero no se pudo dar acceso: ${(e as Error).message}. Vuelve a poner la contraseña en Editar.`);
      }
    } catch {
      toast.error("Error al guardar el staff");
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    const person = people.find((p) => p.key === deleteKey);
    if (!person) return;
    try {
      for (const row of person.rows) await deleteStaff.mutateAsync({ id: row.id, name: row.name });
      toast.success("Staff eliminado");
    } catch {
      toast.error("Error al eliminar el staff");
    } finally {
      setDeleteKey(null);
    }
  };

  const toggleActive = async (list: CrmStaff[], next: "active" | "inactive") => {
    try {
      for (const row of list.filter((r) => r.status !== "invited")) {
        await updateStaff.mutateAsync({ id: row.id, status: next });
      }
      toast.success(next === "active" ? "Staff reactivado" : "Staff desactivado");
    } catch {
      toast.error("Error al cambiar el estado");
    }
  };

  return (
    <>
      <DeleteConfirmDialog
        open={!!deleteKey}
        onOpenChange={(open) => { if (!open) setDeleteKey(null); }}
        onConfirm={handleDelete}
        isPending={deleteStaff.isPending}
        description={agencyView
          ? "Se quitará su acceso a todas las cuentas. Esta acción no se puede deshacer."
          : "Se eliminará el staff permanentemente. Esta acción no se puede deshacer."}
      />

      {showCreate && (
        <StaffDialog
          open rows={[]} accounts={accounts} isSaving={saving}
          onOpenChange={setShowCreate}
          onSave={(basics, access, password) => handleSave([], basics, access, password)}
        />
      )}

      {editing && (
        <StaffDialog
          open rows={editing.rows} accounts={accounts} isSaving={saving}
          onOpenChange={(v) => { if (!v) setEditingKey(null); }}
          onSave={(basics, access, password) => handleSave(editing.rows, basics, access, password)}
        />
      )}

      <div className="space-y-5">
        <div className="flex items-center justify-between">
          <p className="text-sm text-muted-foreground">{people.length} miembro{people.length !== 1 ? "s" : ""}</p>
          <Button onClick={() => setShowCreate(true)} className="rounded-xl gap-2 h-9 text-xs font-medium">
            <Plus size={14} /> Agregar staff
          </Button>
        </div>

        {isLoading ? (
          <div className="flex justify-center py-16">
            <Loader2 size={22} className="animate-spin text-muted-foreground" />
          </div>
        ) : people.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-20 text-center bg-card border rounded-2xl">
            <Users size={30} className="mx-auto text-muted-foreground/20 mb-3" />
            <p className="text-sm font-medium text-muted-foreground">Sin miembros de staff</p>
            <p className="text-xs text-muted-foreground/60 mt-1">Agrega tu equipo y configura sus permisos.</p>
          </div>
        ) : (
          <div className="bg-card border rounded-2xl overflow-hidden divide-y">
            {people.map(({ key, rows: list, first, status }) => {
              // El dueño de una subcuenta ve el staff de la agencia, pero no lo toca.
              const readOnly = (!isSuperAdminUser && list.some((r) => r.added_by_agency))
                || (isCoAdmin && list.some((r) => r.perm_expandlogy?.read));
              const login = staffLoginId(first);
              return (
                <div key={key} className="px-5 py-4 flex items-center gap-3">
                  <div className="w-9 h-9 rounded-xl bg-secondary flex items-center justify-center text-xs font-semibold shrink-0">
                    {first.name.substring(0, 2).toUpperCase()}
                  </div>

                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2">
                      <p className="text-sm font-medium truncate">{first.name}</p>
                      <Badge className={`text-[10px] px-2 py-0 border shrink-0 ${STATUS_STYLE[status]}`}>
                        {STATUS_LABEL[status]}
                      </Badge>
                    </div>
                    <div className="flex items-center gap-2 mt-0.5">
                      {login.kind === "email"
                        ? <Mail size={11} className="text-muted-foreground/50 shrink-0" />
                        : <Phone size={11} className="text-muted-foreground/50 shrink-0" />}
                      <p className="text-xs text-muted-foreground truncate">{login.value}</p>
                      {first.description && (
                        <span className="text-[10px] text-muted-foreground/50 truncate">· {first.description}</span>
                      )}
                    </div>
                    {agencyView && (
                      <p className="text-[11px] text-muted-foreground mt-0.5 truncate">
                        Accede a: {list.map((r) => accountName(r.owner_user_id)).filter(Boolean).join(", ")}
                      </p>
                    )}
                    {first.added_by_name && (
                      <p className="text-[11px] text-muted-foreground/70 mt-0.5 truncate">Agregado por {first.added_by_name}</p>
                    )}
                  </div>

                  {!readOnly && (
                    <div className="flex items-center gap-1 shrink-0">
                      {status !== "invited" && (
                        <button
                          onClick={() => toggleActive(list, status === "inactive" ? "active" : "inactive")}
                          className="p-1.5 rounded-lg hover:bg-secondary transition-colors text-muted-foreground"
                          title={status === "active" ? "Desactivar" : "Reactivar"}
                        >
                          {status === "active"
                            ? <ToggleRight size={16} className="text-emerald-600" />
                            : <ToggleLeft size={16} />}
                        </button>
                      )}
                      <button
                        onClick={() => setEditingKey(key)}
                        className="p-1.5 rounded-lg hover:bg-secondary transition-colors text-muted-foreground"
                        title="Editar"
                      >
                        <Pencil size={14} />
                      </button>
                      <button
                        onClick={() => setDeleteKey(key)}
                        className="p-1.5 rounded-lg hover:bg-destructive/10 transition-colors text-muted-foreground hover:text-destructive"
                        title="Eliminar"
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </>
  );
};

export default StaffTab;
