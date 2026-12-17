// Formulario público /tarjeta: formato y validación de los campos de la tarjeta en el navegador.
// La Edge Function card-submit (supabase/functions/_shared/card-vault.ts) vuelve a validar todo: esto solo da avisos al instante.

export type CardBrand = "visa" | "mastercard" | "amex" | "discover" | "other";

export const CARD_FN = "card-submit";
export const CARD_RETENTION_DAYS = 14;

export const BRAND_LABEL: Record<CardBrand, string> = {
  visa: "Visa", mastercard: "Mastercard", amex: "American Express", discover: "Discover", other: "",
};

export const onlyDigits = (s: string): string => s.replace(/\D/g, "");

export function luhnOk(digits: string): boolean {
  if (!/^\d{12,19}$/.test(digits)) return false;
  let sum = 0;
  let double = false;
  for (let i = digits.length - 1; i >= 0; i--) {
    let d = digits.charCodeAt(i) - 48;
    if (double) { d *= 2; if (d > 9) d -= 9; }
    sum += d;
    double = !double;
  }
  return sum % 10 === 0;
}

export function detectBrand(digits: string): CardBrand {
  if (/^4/.test(digits)) return "visa";
  if (/^(5[1-5]|2(2[2-9][1-9]|2[3-9]\d|[3-6]\d\d|7[01]\d|720))/.test(digits)) return "mastercard";
  if (/^3[47]/.test(digits)) return "amex";
  if (/^(6011|65|64[4-9])/.test(digits)) return "discover";
  return "other";
}

/** American Express: 15 dígitos y CVV de 4; las demás, hasta 19 y CVV de 3. */
export const maxNumberLength = (brand: CardBrand): number => (brand === "amex" ? 15 : 19);
export const cvvLength = (brand: CardBrand): number => (brand === "amex" ? 4 : 3);

/** «4242424242424242» → «4242 4242 4242 4242» (American Express: 4-6-5). */
export function formatCardNumber(input: string): string {
  const digits = onlyDigits(input);
  const brand = detectBrand(digits);
  const d = digits.slice(0, maxNumberLength(brand));
  const groups = brand === "amex" ? [4, 6, 5] : [4, 4, 4, 4, 4];
  const parts: string[] = [];
  let i = 0;
  for (const g of groups) {
    if (i >= d.length) break;
    parts.push(d.slice(i, i + g));
    i += g;
  }
  return parts.join(" ");
}

/** Lo que se escribe → «MM/AA»: la barra aparece al pasar del mes (así se puede borrar sin trabarse). */
export function formatExpiry(input: string): string {
  const d = onlyDigits(input).slice(0, 4);
  // Un primer dígito 2-9 solo puede ser un mes de un dígito: se completa el cero.
  const padded = d.length >= 1 && d[0] > "1" && d.length === 1 ? `0${d}` : d;
  return padded.length > 2 ? `${padded.slice(0, 2)}/${padded.slice(2)}` : padded;
}

/** «08/28» o «08/2028» → mes y año de 4 dígitos; null si no se entiende. */
export function parseExpiry(value: string): { month: number; year: number } | null {
  const m = /^(\d{2})\/(\d{2}|\d{4})$/.exec(value.trim());
  if (!m) return null;
  const month = Number(m[1]);
  let year = Number(m[2]);
  if (month < 1 || month > 12) return null;
  if (year < 100) year += 2000;
  return { month, year };
}

export function isExpired(exp: { month: number; year: number }, now = new Date()): boolean {
  return exp.year < now.getFullYear() || (exp.year === now.getFullYear() && exp.month < now.getMonth() + 1);
}

export interface CardFormValues {
  holder: string; number: string; expiry: string; cvv: string; zip: string;
  /** Solo si la persona no viene del onboarding: su WhatsApp, para saber de quién es la tarjeta. */
  phone: string;
}

export const EMPTY_CARD_FORM: CardFormValues = { holder: "", number: "", expiry: "", cvv: "", zip: "", phone: "" };

export type CardFormField = keyof CardFormValues;

/** Un mensaje por cada campo con problema (los campos correctos no aparecen). `askPhone`: también se pide el WhatsApp. */
export function validateCardForm(v: CardFormValues, opts: { askPhone?: boolean; now?: Date } = {}): Partial<Record<CardFormField, string>> {
  const now = opts.now ?? new Date();
  const errors: Partial<Record<CardFormField, string>> = {};
  const digits = onlyDigits(v.number);
  const brand = detectBrand(digits);
  const exp = parseExpiry(v.expiry);

  if (v.holder.trim().length < 2) errors.holder = "Escribe el nombre como aparece en la tarjeta";
  if (digits.length < 13 || !luhnOk(digits)) errors.number = "Revisa el número de la tarjeta";
  if (!exp) errors.expiry = "Usa el formato MM/AA";
  else if (isExpired(exp, now)) errors.expiry = "La tarjeta está vencida";
  else if (exp.year > now.getFullYear() + 20) errors.expiry = "Revisa la fecha";
  if (v.cvv.length !== cvvLength(brand) || !/^\d+$/.test(v.cvv)) errors.cvv = `${cvvLength(brand)} dígitos`;
  if (!/^[A-Za-z0-9][A-Za-z0-9 -]{1,10}[A-Za-z0-9]$/.test(v.zip.trim())) errors.zip = "Escribe el código postal";
  if (opts.askPhone && onlyDigits(v.phone).length < 7) errors.phone = "Escribe tu número de WhatsApp";
  return errors;
}

/** Cuerpo que recibe la Edge Function card-submit. `submissionId`: el envío del onboarding (de ahí sale de quién es la tarjeta). */
export function buildCardBody(v: CardFormValues, opts: { submissionId?: string; askPhone?: boolean } = {}): Record<string, unknown> {
  const exp = parseExpiry(v.expiry);
  return {
    holder: v.holder.trim(), number: onlyDigits(v.number), exp_month: exp?.month, exp_year: exp?.year, cvv: v.cvv, zip: v.zip.trim(),
    ...(opts.submissionId ? { submission_id: opts.submissionId } : {}),
    ...(opts.askPhone && v.phone.trim() ? { contact_phone: v.phone.trim() } : {}),
  };
}

// ─── CRM › Tarjetas ───────────────────────────────────────────────────────────

/** pending = por agregar · added = ya la agregaste (datos borrados) · expired = nadie la agregó y se borró sola. */
export type CardState = "pending" | "added" | "expired";

export function cardState(c: { status: "pending" | "added"; purged_at: string | null }): CardState {
  if (c.status === "added") return "added";
  return c.purged_at ? "expired" : "pending";
}

/** Días que le quedan antes de que sus datos se borren solos (0 = hoy). */
export function cardDaysLeft(createdAt: string, now = new Date()): number {
  const elapsed = Math.floor((now.getTime() - new Date(createdAt).getTime()) / 86_400_000);
  return Math.max(0, CARD_RETENTION_DAYS - elapsed);
}
