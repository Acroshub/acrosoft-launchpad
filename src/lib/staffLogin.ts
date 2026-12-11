/**
 * Staff sin correo: entra con su teléfono (login-with-phone lo busca en crm_staff.phone), pero Supabase Auth necesita
 * un correo, así que se guarda uno interno que nadie usa ni recibe: <dígitos del teléfono>@staff.acrosoftlabs.com.
 */
export const STAFF_PHONE_EMAIL_DOMAIN = "staff.acrosoftlabs.com";

export const MIN_STAFF_PASSWORD = 8;

/** Correo interno para un staff que solo tiene teléfono; null si el número no sirve. */
export function staffPhoneEmail(phone: string | null | undefined): string | null {
  const digits = String(phone ?? "").replace(/\D/g, "");
  return digits.length >= 7 && digits.length <= 15 ? `${digits}@${STAFF_PHONE_EMAIL_DOMAIN}` : null;
}

/** ¿Es el correo interno de un staff sin correo? */
export const isStaffPhoneEmail = (email: string | null | undefined): boolean =>
  String(email ?? "").toLowerCase().endsWith(`@${STAFF_PHONE_EMAIL_DOMAIN}`);

/** Con qué entra al CRM: su correo, o su teléfono si no tiene. */
export function staffLoginId(s: { email: string | null | undefined; phone: string | null | undefined }): { kind: "email" | "phone"; value: string } {
  return isStaffPhoneEmail(s.email)
    ? { kind: "phone", value: String(s.phone ?? "").trim() }
    : { kind: "email", value: String(s.email ?? "").trim() };
}
