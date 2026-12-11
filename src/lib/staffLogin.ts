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

// Sin caracteres que se confunden al dictarla o escribirla (0/O, 1/l/I).
const PW_LOWER = "abcdefghijkmnpqrstuvwxyz";
const PW_UPPER = "ABCDEFGHJKLMNPQRSTUVWXYZ";
const PW_DIGITS = "23456789";
const PW_ALPHABET = PW_LOWER + PW_UPPER + PW_DIGITS;

/**
 * Contraseña aleatoria fácil de pasar por WhatsApp: 3 bloques de 4 separados por guiones (p. ej. «Xk7m-Pq4r-Za9t»),
 * con al menos una minúscula, una mayúscula y un número. Usa crypto.getRandomValues.
 */
export function generateStaffPassword(random: (n: number) => Uint32Array = (n) => crypto.getRandomValues(new Uint32Array(n))): string {
  for (;;) {
    const values = random(12);
    const chars = Array.from(values, (v) => PW_ALPHABET[v % PW_ALPHABET.length]);
    const pw = [chars.slice(0, 4), chars.slice(4, 8), chars.slice(8, 12)].map((g) => g.join("")).join("-");
    if (/[a-z]/.test(pw) && /[A-Z]/.test(pw) && /[0-9]/.test(pw)) return pw;
  }
}
