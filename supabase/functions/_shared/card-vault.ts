// Tarjetas del formulario público /tarjeta: validación y cifrado.
// Lo que la persona escribe (número, vencimiento, CVV, ZIP, nombre en la tarjeta) se cifra con AES-256-GCM antes de tocar la base de datos; en la
// base solo queda el texto cifrado, más datos NO sensibles para reconocer la tarjeta (marca y últimos 4). La llave (CARD_VAULT_KEY) vive solo en los
// secretos de las Edge Functions: quien viera la base de datos no podría leer ninguna tarjeta.
// El id de la fila se usa como «dato autenticado» del cifrado: un texto cifrado copiado a otra fila no se puede descifrar.
// Ojo: nunca registrar (console.log) el cuerpo de la petición ni el resultado del descifrado.
import { isValidPhone, isValidUUID, sanitizeText } from "./validate.ts";

export type CardBrand = "visa" | "mastercard" | "amex" | "discover" | "other";

/** Días que se conserva la tarjeta cifrada si nadie la marca como agregada (después se borra sola). */
export const CARD_RETENTION_DAYS = 14;

export const onlyDigits = (s: string): string => s.replace(/\D/g, "");

/** Algoritmo de Luhn: detecta números mal escritos antes de guardarlos. */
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

export interface CardSecret {
  holder: string;
  number: string;
  exp_month: number;
  exp_year: number;
  cvv: string;
  zip: string;
}

export interface CardRequest {
  brand: CardBrand;
  last4: string;
  secret: CardSecret;
  /** Solo cuando la persona no viene del onboarding: su WhatsApp, para saber de quién es la tarjeta. Vacío si no se pidió. */
  contactPhone: string;
  /** Envío del onboarding del que viene (uuid), si lo trae. */
  submissionId: string;
}

/** Valida el cuerpo del formulario. `now` se puede inyectar para probar el vencimiento. */
export function parseCardRequest(body: unknown, now = new Date()): { ok: true; value: CardRequest } | { ok: false; error: string } {
  const b = (body && typeof body === "object" ? body : {}) as Record<string, unknown>;
  const text = (v: unknown, max: number) => sanitizeText(v, max);

  // Teléfono opcional (solo si no viene del onboarding): si viene, tiene que ser un teléfono.
  const contactPhone = text(b.contact_phone, 40);
  if (contactPhone && (!isValidPhone(contactPhone) || onlyDigits(contactPhone).length < 7)) return { ok: false, error: "Revisa tu número de WhatsApp" };
  const submissionId = isValidUUID(b.submission_id) ? String(b.submission_id) : "";

  const holder = text(b.holder, 80);
  if (holder.length < 2) return { ok: false, error: "Escribe el nombre que aparece en la tarjeta" };

  const number = onlyDigits(String(b.number ?? ""));
  if (number.length < 13 || number.length > 19 || !luhnOk(number)) return { ok: false, error: "El número de la tarjeta no es válido" };
  const brand = detectBrand(number);

  const month = Number(b.exp_month);
  let year = Number(b.exp_year);
  if (!Number.isInteger(month) || month < 1 || month > 12 || !Number.isInteger(year)) return { ok: false, error: "La fecha de vencimiento no es válida" };
  if (year < 100) year += 2000;
  const thisYear = now.getUTCFullYear();
  const thisMonth = now.getUTCMonth() + 1;
  if (year < thisYear || (year === thisYear && month < thisMonth)) return { ok: false, error: "La tarjeta está vencida" };
  if (year > thisYear + 20) return { ok: false, error: "La fecha de vencimiento no es válida" };

  const cvv = String(b.cvv ?? "");
  if (!new RegExp(`^\\d{${brand === "amex" ? 4 : 3}}$`).test(cvv)) {
    return { ok: false, error: brand === "amex" ? "El código de seguridad de American Express tiene 4 dígitos" : "El código de seguridad tiene 3 dígitos" };
  }

  const zip = text(b.zip, 12);
  if (!/^[A-Za-z0-9][A-Za-z0-9 \-]{1,10}[A-Za-z0-9]$/.test(zip)) return { ok: false, error: "Escribe el código postal (ZIP) de la tarjeta" };

  return {
    ok: true,
    value: {
      brand, last4: number.slice(-4), contactPhone, submissionId,
      secret: { holder, number, exp_month: month, exp_year: year, cvv, zip },
    },
  };
}

// ─── Cifrado ──────────────────────────────────────────────────────────────────

const b64 = (bytes: Uint8Array): string => btoa(String.fromCharCode(...bytes));
const unb64 = (s: string): Uint8Array<ArrayBuffer> => {
  const bin = atob(s);
  const out = new Uint8Array(new ArrayBuffer(bin.length));
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
};
const enc = new TextEncoder();

/** Llave de 32 bytes en base64 (secreto CARD_VAULT_KEY). Lanza si falta o no mide 32 bytes. */
export async function importVaultKey(base64Key: string | undefined): Promise<CryptoKey> {
  if (!base64Key) throw new Error("Falta el secreto CARD_VAULT_KEY");
  const raw = unb64(base64Key.trim());
  if (raw.length !== 32) throw new Error("CARD_VAULT_KEY debe medir 32 bytes (base64)");
  return await crypto.subtle.importKey("raw", raw, "AES-GCM", false, ["encrypt", "decrypt"]);
}

/** «v1.<iv>.<cifrado>» en base64. IV aleatorio nuevo en cada cifrado. */
export async function encryptCard(key: CryptoKey, rowId: string, secret: CardSecret): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(
    await crypto.subtle.encrypt({ name: "AES-GCM", iv, additionalData: enc.encode(rowId) }, key, enc.encode(JSON.stringify(secret))),
  );
  return `v1.${b64(iv)}.${b64(ct)}`;
}

export async function decryptCard(key: CryptoKey, rowId: string, vault: string): Promise<CardSecret> {
  const [version, iv, ct] = vault.split(".");
  if (version !== "v1" || !iv || !ct) throw new Error("Formato de tarjeta desconocido");
  const plain = await crypto.subtle.decrypt(
    { name: "AES-GCM", iv: unb64(iv), additionalData: enc.encode(rowId) }, key, unb64(ct),
  );
  return JSON.parse(new TextDecoder().decode(plain)) as CardSecret;
}
