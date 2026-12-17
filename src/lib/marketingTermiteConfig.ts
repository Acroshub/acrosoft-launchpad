import {
  MARKETING_TREE_PIXEL_ID, MARKETING_TREE_WHATSAPP, buildMarketingTreeBody,
} from "./marketingTreeConfig";
import type { MarketingLanding, MarketingTreeForm, MarketingTreeVariant } from "./marketingTreeConfig";

// Configuración de la landing /marketing-termite: copia de /marketing-tree para dueños de negocios de termite tenting (fumigación de termitas con carpa) en
// EE.UU. Mismo formulario de 1 paso, mismo split test 50/50 (una pantalla vs. 3 pantallas) y mismo mes gratis; cambian el nicho en el texto, los iconos y el
// backend: la Edge Function `marketing-termite-request` guarda cada pedido en SU formulario del CRM (slug marketing-termite) con la etiqueta marketing-termite,
// para no mezclar estos contactos con los de tree service. El formulario (campos, validación, teléfono) es el mismo código que el de /marketing-tree.

export const MARKETING_TERMITE_SLUG = "marketing-termite";
export const MARKETING_TERMITE_FN = "marketing-termite-request";

/** Pixel de Meta: el mismo que /marketing-tree (la Conversions API usa el token de ese pixel). Los eventos se distinguen por `content_ids`. */
export const MARKETING_TERMITE_PIXEL_ID: string = MARKETING_TREE_PIXEL_ID;

/** Filas de la tabla comparativa: las mismas que en /marketing-tree (hablan de la agencia, no del nicho). */
export { MARKETING_TREE_COMPARISON as MARKETING_TERMITE_COMPARISON } from "./marketingTreeConfig";

/** Mensaje que la persona envía por WhatsApp con los datos que llenó. */
export function marketingTermiteWhatsappMessage(f: MarketingTreeForm): string {
  const b = buildMarketingTreeBody(f);
  return [
    "Hola, sí quiero más clientes para mi negocio de termite tenting (1 mes gratis de marketing)",
    "",
    `Nombre: ${b.name}`,
    `Negocio: ${b.business}`,
    `Ciudad, Estado y ZIP: ${b.location}`,
    `WhatsApp: ${b.whatsapp}`,
  ].join("\n");
}

export function marketingTermiteWhatsappUrl(f: MarketingTreeForm): string {
  return `https://wa.me/${MARKETING_TREE_WHATSAPP}?text=${encodeURIComponent(marketingTermiteWhatsappMessage(f))}`;
}

export function marketingTermiteEventParams(variant?: MarketingTreeVariant) {
  return {
    content_name: "Marketing para negocios de termite tenting · 1 mes gratis",
    content_ids: [MARKETING_TERMITE_SLUG],
    content_category: "marketing",
    // Split test: Meta puede separar visitas y leads por versión. En la vista previa con ?v= no se manda.
    ...(variant ? { ab_variant: variant } : {}),
  };
}

/** Lo que cambia respecto a /marketing-tree; el diálogo del formulario, el split y la cabecera lo reciben como `landing`. */
export const MARKETING_TERMITE_LANDING: MarketingLanding = {
  fn: MARKETING_TERMITE_FN,
  pixelId: MARKETING_TERMITE_PIXEL_ID,
  pageTitle: "Anuncios en Facebook y Google para Termite Tenting | 1 mes gratis",
  splitKey: "mtm_split_v1",
  businessPlaceholder: "Ej: Ramírez Termite Control",
  eventParams: marketingTermiteEventParams,
  whatsappUrl: marketingTermiteWhatsappUrl,
};
