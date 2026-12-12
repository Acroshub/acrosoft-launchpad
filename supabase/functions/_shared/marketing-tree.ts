/**
 * Lógica pura de la landing /marketing-tree (anuncios en Facebook y Google para tree service, 1 mes gratis): validación del pedido, datos que se guardan
 * en el formulario del CRM y el aviso push al superadmin. Sin red ni Supabase para poder probarla con `deno test`.
 */
import { isValidEmail, isValidPhone, sanitizeText } from "./validate.ts";

export const MARKETING_TREE_SLUG = "marketing-tree";
export const MARKETING_TREE_TAG = "marketing-tree";
/** Un mismo WhatsApp no duplica su pedido dentro de esta ventana. */
export const MARKETING_TREE_DEDUPE_DAYS = 30;

/** Split test: «normal» (una pantalla) y «pasos» (3 pantallas). Cada contacto queda etiquetado con la versión que vio. */
export const MARKETING_TREE_VARIANTS = ["normal", "pasos"] as const;
export type MarketingTreeVariant = typeof MARKETING_TREE_VARIANTS[number];
const VARIANT_TAG_PREFIX = "marketing-tree-v-";
/** Etiqueta de la versión: marketing-tree-v-normal / marketing-tree-v-pasos. */
export const variantTag = (v: MarketingTreeVariant): string => `${VARIANT_TAG_PREFIX}${v}`;
/** Versión que manda la landing; cualquier otra cosa (falta, valor raro) es null y no se etiqueta. */
export function parseVariant(body: unknown): MarketingTreeVariant | null {
  const v = (body && typeof body === "object" ? (body as Record<string, unknown>).variant : undefined);
  return MARKETING_TREE_VARIANTS.find((x) => x === v) ?? null;
}
/** Agrega la etiqueta de versión SOLO si el contacto aún no tiene ninguna: gana la primera que vio, nunca queda con las dos. */
export function withVariantTag(tags: string[], variant: MarketingTreeVariant | null): string[] {
  if (!variant || tags.some((t) => t.startsWith(VARIANT_TAG_PREFIX))) return tags;
  return [...tags, variantTag(variant)];
}
/** `visitor_id` que manda la landing: un uuid. Cualquier otra cosa es null y la visita no se cuenta. */
export function parseVisitorId(body: unknown): string | null {
  const v = (body && typeof body === "object" ? (body as Record<string, unknown>).visitor_id : undefined);
  return typeof v === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v) ? v.toLowerCase() : null;
}

/** Ids de los campos del formulario del CRM «Marketing Tree Service» (ver migraciones 20261130_marketing_tree_form.sql y 20261130c_marketing_tree_location.sql). */
export const MT_FIELD = {
  name: "field_name",
  business: "field_business",
  location: "field_location",
  whatsapp: "field_whatsapp",
  email: "field_email",
} as const;

export interface MarketingTreeRequest {
  name: string;
  business: string;
  whatsapp: string;
  /** Ciudad, estado y ZIP (texto libre). "" solo en envíos del formulario anterior. */
  location: string;
  /** El formulario ya no pide correo: solo llega desde páginas abiertas con la versión anterior; "" si no vino. */
  email: string;
}

/**
 * Valida el cuerpo que manda la landing: nombre, negocio, WhatsApp y ubicación. Se sigue aceptando el formulario anterior (correo en lugar de ubicación)
 * para no perder envíos de quien tenga abierta la página vieja.
 */
export function parseMarketingTreeRequest(body: unknown): { ok: true; value: MarketingTreeRequest } | { ok: false; error: string } {
  const b = (body && typeof body === "object" ? body : {}) as Record<string, unknown>;
  const name = sanitizeText(b.name, 120);
  const business = sanitizeText(b.business, 120);
  const whatsapp = sanitizeText(b.whatsapp, 30);
  const location = sanitizeText(b.location, 120);
  const rawEmail = sanitizeText(b.email, 254).toLowerCase();
  const email = rawEmail && isValidEmail(rawEmail) ? rawEmail : "";
  if (name.length < 3) return { ok: false, error: "Falta tu nombre y apellido" };
  if (!business) return { ok: false, error: "Falta el nombre del negocio" };
  if (location.length < 3 && !email) return { ok: false, error: "Falta tu ciudad, estado y ZIP code" };
  if (!isValidPhone(whatsapp) || whatsapp.replace(/\D/g, "").length < 8) return { ok: false, error: "WhatsApp inválido" };
  return { ok: true, value: { name, business, whatsapp, location, email } };
}

/** Lo que se guarda en `crm_form_submissions.data` (y en la ficha del contacto): llaves = ids del formulario del CRM. */
export function buildSubmissionData(v: MarketingTreeRequest): Record<string, string> {
  return {
    [MT_FIELD.name]: v.name,
    [MT_FIELD.business]: v.business,
    [MT_FIELD.location]: v.location,
    [MT_FIELD.whatsapp]: v.whatsapp,
    ...(v.email ? { [MT_FIELD.email]: v.email } : {}),
  };
}

/** Pixel de Meta de la landing (el mismo de las demás landings tree; un test verifica que coincida con el del front). */
export const MARKETING_TREE_PIXEL_ID = "1013028214851437";

/** `custom_data` del Lead: igual a `marketingTreeEventParams` del front (un test lo verifica) para que navegador y servidor cuenten lo mismo. */
export function marketingTreeLeadCustomData(variant: MarketingTreeVariant | null): Record<string, unknown> {
  return {
    content_name: "Marketing para negocios de tree service · 1 mes gratis",
    content_ids: [MARKETING_TREE_SLUG],
    content_category: "marketing",
    ...(variant ? { ab_variant: variant } : {}),
  };
}
