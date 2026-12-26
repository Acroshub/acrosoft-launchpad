import { MARKETING_TREE_WHATSAPP, buildMarketingTreeBody } from "./marketingTreeConfig";
import type { MarketingLanding, MarketingTreeForm, MarketingTreeVariant } from "./marketingTreeConfig";

// Configuración de la landing /carpentry: copia de /marketing-tree para dueños de negocios de finish carpentry (escaleras, pisos y muebles) en
// EE.UU. Mismo formulario de 1 paso, mismo split test 50/50 (una pantalla vs. 3 pantallas) y mismo mes gratis; cambian el nicho en el texto, los iconos y el
// backend: la Edge Function `marketing-carpentry-request` guarda cada pedido en SU formulario del CRM (slug marketing-carpentry) con la etiqueta
// marketing-carpentry, para no mezclar estos contactos con los de otros nichos. El formulario (campos, validación, teléfono) es el mismo código que el de /marketing-tree.

export const MARKETING_CARPENTRY_SLUG = "marketing-carpentry";
export const MARKETING_CARPENTRY_FN = "marketing-carpentry-request";

/**
 * Pixel de Meta propio de finish carpentry. Vacío = la página no carga ningún pixel ni manda eventos (a propósito: no se comparte el de otro nicho para no
 * mezclar públicos). Al pegar aquí el ID salen solos PageView y ViewContent al cargar, Lead al guardar el formulario y Contact al tocar «Confirmar».
 * Sin Conversions API: la Edge Function no manda nada a Meta.
 */
export const MARKETING_CARPENTRY_PIXEL_ID: string = "";

/** Filas de la tabla comparativa: las mismas que en /marketing-tree (hablan de la agencia, no del nicho). */
export { MARKETING_TREE_COMPARISON as MARKETING_CARPENTRY_COMPARISON } from "./marketingTreeConfig";

/** Mensaje que la persona envía por WhatsApp con los datos que llenó. */
export function marketingCarpentryWhatsappMessage(f: MarketingTreeForm): string {
  const b = buildMarketingTreeBody(f);
  return [
    "Hola, sí quiero más clientes para mi negocio de finish carpentry (1 mes gratis de marketing)",
    "",
    `Nombre: ${b.name}`,
    `Negocio: ${b.business}`,
    `Ciudad, Estado y ZIP: ${b.location}`,
    `WhatsApp: ${b.whatsapp}`,
  ].join("\n");
}

export function marketingCarpentryWhatsappUrl(f: MarketingTreeForm): string {
  return `https://wa.me/${MARKETING_TREE_WHATSAPP}?text=${encodeURIComponent(marketingCarpentryWhatsappMessage(f))}`;
}

export function marketingCarpentryEventParams(variant?: MarketingTreeVariant) {
  return {
    content_name: "Marketing para negocios de finish carpentry · 1 mes gratis",
    content_ids: [MARKETING_CARPENTRY_SLUG],
    content_category: "marketing",
    // Split test: Meta puede separar visitas y leads por versión. En la vista previa con ?v= no se manda.
    ...(variant ? { ab_variant: variant } : {}),
  };
}

/** Lo que cambia respecto a /marketing-tree; el diálogo del formulario, el split y la cabecera lo reciben como `landing`. */
export const MARKETING_CARPENTRY_LANDING: MarketingLanding = {
  fn: MARKETING_CARPENTRY_FN,
  pixelId: MARKETING_CARPENTRY_PIXEL_ID,
  pageTitle: "Anuncios en Facebook y Google para Finish Carpentry | 1 mes gratis",
  splitKey: "mca_split_v1",
  businessPlaceholder: "Ej: Ramírez Finish Carpentry",
  eventParams: marketingCarpentryEventParams,
  whatsappUrl: marketingCarpentryWhatsappUrl,
  contactEvent: true,
};
