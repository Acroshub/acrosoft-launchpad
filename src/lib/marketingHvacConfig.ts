import { MARKETING_TREE_WHATSAPP, buildMarketingTreeBody } from "./marketingTreeConfig";
import { WEBSITE_HVAC_PIXEL_ID } from "./websiteHvacConfig";
import type { MarketingLanding, MarketingTreeForm, MarketingTreeVariant } from "./marketingTreeConfig";

// Configuración de la landing /marketing-hvac: copia de /marketing-tree para dueños de negocios de HVAC (aire acondicionado y calefacción) en
// EE.UU. Mismo formulario de 1 paso, mismo split test 50/50 (una pantalla vs. 3 pantallas) y mismo mes gratis; cambian el nicho en el texto, los iconos y el
// backend: la Edge Function `marketing-hvac-request` guarda cada pedido en SU formulario del CRM (slug marketing-hvac) con la etiqueta marketing-hvac,
// para no mezclar estos contactos con los de tree service. El formulario (campos, validación, teléfono) es el mismo código que el de /marketing-tree.

export const MARKETING_HVAC_SLUG = "marketing-hvac";
export const MARKETING_HVAC_FN = "marketing-hvac-request";

/**
 * Pixel de Meta de HVAC (4563434847244973): el mismo de /website-hvac, así todo el público de dueños de HVAC queda en un solo pixel y NO se mezcla con el de tree
 * service / termite (el de /marketing-tree). Las dos landings de HVAC se distinguen por `content_ids` (marketing-hvac vs. website-hvac).
 * Eventos del navegador: PageView y ViewContent al cargar, Lead al guardar el formulario (pedido nuevo) y Contact cuando la persona toca «Confirmar» por
 * WhatsApp. SIN Conversions API por ahora (decisión de Daniel, 2026-12-18): la Edge Function no manda nada a Meta.
 */
export const MARKETING_HVAC_PIXEL_ID: string = WEBSITE_HVAC_PIXEL_ID;

/** Filas de la tabla comparativa: las mismas que en /marketing-tree (hablan de la agencia, no del nicho). */
export { MARKETING_TREE_COMPARISON as MARKETING_HVAC_COMPARISON } from "./marketingTreeConfig";

/** Mensaje que la persona envía por WhatsApp con los datos que llenó. */
export function marketingHvacWhatsappMessage(f: MarketingTreeForm): string {
  const b = buildMarketingTreeBody(f);
  return [
    "Hola, sí quiero más clientes para mi negocio de HVAC (1 mes gratis de marketing)",
    "",
    `Nombre: ${b.name}`,
    `Negocio: ${b.business}`,
    `Ciudad, Estado y ZIP: ${b.location}`,
    `WhatsApp: ${b.whatsapp}`,
  ].join("\n");
}

export function marketingHvacWhatsappUrl(f: MarketingTreeForm): string {
  return `https://wa.me/${MARKETING_TREE_WHATSAPP}?text=${encodeURIComponent(marketingHvacWhatsappMessage(f))}`;
}

export function marketingHvacEventParams(variant?: MarketingTreeVariant) {
  return {
    content_name: "Marketing para negocios de HVAC · 1 mes gratis",
    content_ids: [MARKETING_HVAC_SLUG],
    content_category: "marketing",
    // Split test: Meta puede separar visitas y leads por versión. En la vista previa con ?v= no se manda.
    ...(variant ? { ab_variant: variant } : {}),
  };
}

/** Lo que cambia respecto a /marketing-tree; el diálogo del formulario, el split y la cabecera lo reciben como `landing`. */
export const MARKETING_HVAC_LANDING: MarketingLanding = {
  fn: MARKETING_HVAC_FN,
  pixelId: MARKETING_HVAC_PIXEL_ID,
  pageTitle: "Anuncios en Facebook y Google para Negocios de HVAC | 1 mes gratis",
  splitKey: "mhv_split_v1",
  businessPlaceholder: "Ej: Ramírez Heating & Air",
  eventParams: marketingHvacEventParams,
  whatsappUrl: marketingHvacWhatsappUrl,
  contactEvent: true,
};
