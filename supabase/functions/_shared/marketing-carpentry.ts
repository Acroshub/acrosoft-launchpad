/**
 * Lógica pura de la landing /carpentry (copia de /marketing-tree para negocios de Finish Carpentry): constantes propias (formulario del CRM, etiqueta,
 * etiquetas del split test). La validación del pedido, los datos que se guardan y el parseo de variante/visitante son los MISMOS que los
 * de /marketing-tree (`marketing-tree.ts`): el formulario es idéntico. Sin red ni Supabase para poder probarla con `deno test`.
 */
import type { MarketingTreeVariant } from "./marketing-tree.ts";

export {
  MARKETING_TREE_DEDUPE_DAYS as MARKETING_CARPENTRY_DEDUPE_DAYS, MT_FIELD,
  buildSubmissionData, parseMarketingTreeRequest as parseMarketingCarpentryRequest, parseVariant, parseVisitorId,
} from "./marketing-tree.ts";

export const MARKETING_CARPENTRY_SLUG = "marketing-carpentry";
export const MARKETING_CARPENTRY_TAG = "marketing-carpentry";

const VARIANT_TAG_PREFIX = "marketing-carpentry-v-";
/** Etiqueta de la versión: marketing-carpentry-v-normal / marketing-carpentry-v-pasos. */
export const variantTag = (v: MarketingTreeVariant): string => `${VARIANT_TAG_PREFIX}${v}`;
/** Agrega la etiqueta de versión SOLO si el contacto aún no tiene ninguna: gana la primera que vio, nunca queda con las dos. */
export function withVariantTag(tags: string[], variant: MarketingTreeVariant | null): string[] {
  if (!variant || tags.some((t) => t.startsWith(VARIANT_TAG_PREFIX))) return tags;
  return [...tags, variantTag(variant)];
}
