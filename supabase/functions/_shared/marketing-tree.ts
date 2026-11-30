/**
 * Lógica pura de la landing /marketing-tree (anuncios en Facebook y Google para tree service, 1 mes gratis): validación del pedido, datos que se guardan
 * en el formulario del CRM y el aviso push al superadmin. Sin red ni Supabase para poder probarla con `deno test`.
 */
import { isValidEmail, isValidPhone, sanitizeText } from "./validate.ts";

export const MARKETING_TREE_SLUG = "marketing-tree";
export const MARKETING_TREE_TAG = "marketing-tree";
/** Un mismo correo no duplica su pedido dentro de esta ventana. */
export const MARKETING_TREE_DEDUPE_DAYS = 30;

/** Ids de los campos del formulario del CRM «Marketing Tree Service» (ver migración 20261130_marketing_tree_form.sql). */
export const MT_FIELD = {
  name: "field_name",
  business: "field_business",
  whatsapp: "field_whatsapp",
  email: "field_email",
} as const;

export interface MarketingTreeRequest { name: string; business: string; whatsapp: string; email: string }

/** Valida el cuerpo que manda la landing: los 4 datos son obligatorios. */
export function parseMarketingTreeRequest(body: unknown): { ok: true; value: MarketingTreeRequest } | { ok: false; error: string } {
  const b = (body && typeof body === "object" ? body : {}) as Record<string, unknown>;
  const name = sanitizeText(b.name, 120);
  const business = sanitizeText(b.business, 120);
  const whatsapp = sanitizeText(b.whatsapp, 30);
  const email = sanitizeText(b.email, 254).toLowerCase();
  if (name.length < 3) return { ok: false, error: "Falta tu nombre y apellido" };
  if (!business) return { ok: false, error: "Falta el nombre del negocio" };
  if (!isValidPhone(whatsapp) || whatsapp.replace(/\D/g, "").length < 8) return { ok: false, error: "WhatsApp inválido" };
  if (!isValidEmail(email)) return { ok: false, error: "Correo inválido" };
  return { ok: true, value: { name, business, whatsapp, email } };
}

/** Lo que se guarda en `crm_form_submissions.data` (y en la ficha del contacto): llaves = ids del formulario del CRM. */
export function buildSubmissionData(v: MarketingTreeRequest): Record<string, string> {
  return {
    [MT_FIELD.name]: v.name,
    [MT_FIELD.business]: v.business,
    [MT_FIELD.whatsapp]: v.whatsapp,
    [MT_FIELD.email]: v.email,
  };
}

export function buildMarketingTreePush(v: MarketingTreeRequest): { title: string; body: string; url: string } {
  return {
    title: "🌳 Nuevo lead · Marketing Tree Service",
    body: `${v.name} · ${v.business}\n${v.whatsapp}`,
    url: "/crm",
  };
}
