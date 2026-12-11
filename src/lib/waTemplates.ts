import type { CrmWaTemplate } from "@/lib/supabase";

// Los envíos del CRM (Envíos, Seguimientos, Automatizaciones) solo rellenan variables
// del cuerpo. Una plantilla con variables en el encabezado o en un botón, encabezado
// multimedia o de ubicación, o de Autenticación, Meta la rechazaría al enviarla.
// Misma regla que public.admin_wa_templates() en 20261211a_plantillas_meta_todas.sql.
const SENDABLE_BUTTONS = new Set(["QUICK_REPLY", "PHONE_NUMBER", "URL"]);

type SendableFields = Pick<CrmWaTemplate, "category" | "header_type" | "header_text" | "buttons">;

export function isSendableTemplate(t: SendableFields): boolean {
  if (t.category === "AUTHENTICATION") return false;
  if (t.header_type !== "NONE" && t.header_type !== "TEXT") return false;
  if (t.header_type === "TEXT" && (t.header_text ?? "").includes("{{")) return false;
  return (t.buttons ?? []).every((b) => {
    const btn = b as { type?: string; url?: string };
    if (!SENDABLE_BUTTONS.has(btn.type ?? "")) return false;
    return !(btn.type === "URL" && (btn.url ?? "").includes("{{"));
  });
}

// Se puede editar en el CRM solo lo que el formulario sabe representar (cuerpo + botones).
export function isEditableTemplate(t: SendableFields): boolean {
  return t.category !== "AUTHENTICATION" && t.header_type === "NONE";
}

export const CATEGORY_LABEL: Record<CrmWaTemplate["category"], string> = {
  MARKETING: "Marketing",
  UTILITY: "Utilidad",
  AUTHENTICATION: "Autenticación",
};
