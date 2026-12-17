/**
 * Lógica pura de la landing /marketing-termite (copia de /marketing-tree para negocios de termite tenting): constantes propias (formulario del CRM, etiqueta,
 * etiquetas del split test, custom_data del Lead). La validación del pedido, los datos que se guardan y el parseo de variante/visitante son los MISMOS que los
 * de /marketing-tree (`marketing-tree.ts`): el formulario es idéntico. Sin red ni Supabase para poder probarla con `deno test`.
 */
import type { MarketingTreeVariant } from "./marketing-tree.ts";

export {
  MARKETING_TREE_DEDUPE_DAYS as MARKETING_TERMITE_DEDUPE_DAYS, MARKETING_TREE_PIXEL_ID as MARKETING_TERMITE_PIXEL_ID, MT_FIELD,
  buildSubmissionData, parseMarketingTreeRequest as parseMarketingTermiteRequest, parseVariant, parseVisitorId,
} from "./marketing-tree.ts";

export const MARKETING_TERMITE_SLUG = "marketing-termite";
export const MARKETING_TERMITE_TAG = "marketing-termite";

const VARIANT_TAG_PREFIX = "marketing-termite-v-";
/** Etiqueta de la versión: marketing-termite-v-normal / marketing-termite-v-pasos. */
export const variantTag = (v: MarketingTreeVariant): string => `${VARIANT_TAG_PREFIX}${v}`;
/** Agrega la etiqueta de versión SOLO si el contacto aún no tiene ninguna: gana la primera que vio, nunca queda con las dos. */
export function withVariantTag(tags: string[], variant: MarketingTreeVariant | null): string[] {
  if (!variant || tags.some((t) => t.startsWith(VARIANT_TAG_PREFIX))) return tags;
  return [...tags, variantTag(variant)];
}

/** `custom_data` del Lead: igual a `marketingTermiteEventParams` del front (un test lo verifica) para que navegador y servidor cuenten lo mismo. */
export function marketingTermiteLeadCustomData(variant: MarketingTreeVariant | null): Record<string, unknown> {
  return {
    content_name: "Marketing para negocios de termite tenting · 1 mes gratis",
    content_ids: [MARKETING_TERMITE_SLUG],
    content_category: "marketing",
    ...(variant ? { ab_variant: variant } : {}),
  };
}
