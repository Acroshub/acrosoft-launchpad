// Formularios que se guardan primero por TELÉFONO: si ya hay un contacto con ese número (aunque esté escrito distinto: +1 305…, 3055550100,
// 13055550100) las respuestas se guardan en ESE contacto; si no, se crea uno nuevo (o, si trae correo, se sigue la regla de siempre por correo).
// Hoy solo el onboarding: llega gente que ya habló por WhatsApp o llenó otra landing, y no queremos un contacto duplicado.
export const PHONE_FIRST_FORM_SLUGS = ["onboarding-acros"];

export interface ExistingContact {
  id: string;
  name: string | null;
  email: string | null;
  phone: string | null;
  tags: string[] | null;
  custom_fields: Record<string, unknown> | null;
}

export interface FormIncoming {
  name: string;
  email: string;
  phone: string;
  autoTags: string[];
  formId: string;
  formData: Record<string, unknown>;
}

const isBlankName = (n: string | null | undefined) => !n || !n.trim() || n.trim().toLowerCase() === "sin nombre";

/**
 * Qué se actualiza en un contacto que YA existía cuando alguien llena el formulario:
 *  · el nombre, correo y teléfono que ya tenía no se pisan (solo se completan si estaban vacíos);
 *  · las etiquetas se suman; las respuestas del formulario se guardan junto a las que ya tenía (por id de formulario).
 */
export function mergeIntoExistingContact(existing: ExistingContact, incoming: FormIncoming): Record<string, unknown> {
  const patch: Record<string, unknown> = {
    tags: Array.from(new Set([...(existing.tags ?? []), ...incoming.autoTags])),
  };
  if (isBlankName(existing.name) && incoming.name) patch.name = incoming.name;
  if (!existing.email && incoming.email) patch.email = incoming.email;
  if (!existing.phone && incoming.phone) patch.phone = incoming.phone;
  if (Object.keys(incoming.formData).length > 0) {
    patch.custom_fields = { ...(existing.custom_fields ?? {}), [incoming.formId]: incoming.formData };
  }
  return patch;
}
