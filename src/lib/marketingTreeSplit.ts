import { MARKETING_TREE_LANDING } from "./marketingTreeConfig";
import type { MarketingLanding, MarketingTreeVariant } from "./marketingTreeConfig";
import { uuid } from "@/lib/uuid";

// Split test de /marketing-tree: la landing de una sola pantalla («normal») y la de 3 pantallas («pasos») se reparten el tráfico 50/50 en la MISMA URL,
// sin redirigir (mismo método que /website-tree). Cada visitante conserva la versión que le tocó (localStorage), se cuenta una visita única en Supabase,
// el contacto queda etiquetado (marketing-tree-v-normal / -v-pasos) y la versión va como parámetro en los eventos del pixel.
//
// `?v=normal` o `?v=pasos` fuerzan una versión para previsualizarla: esa visita NO se guarda, NO se cuenta y NO etiqueta (no ensucia el test).

export interface MarketingTreeSplit {
  variant: MarketingTreeVariant;
  /** uuid del visitante (guardado en su navegador). */
  visitorId: string;
}

export const MARKETING_TREE_SPLIT_KEY = MARKETING_TREE_LANDING.splitKey;

const isVariant = (v: unknown): v is MarketingTreeVariant => v === "normal" || v === "pasos";
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Decide qué versión ve esta persona. Con `?v=` es vista previa: no cuenta para el test.
 * Si el navegador no deja guardar (modo privado, storage bloqueado), igual se reparte 50/50 en cada carga.
 */
export function resolveMarketingTreeSplit(
  search: string = typeof window === "undefined" ? "" : window.location.search,
  random: () => number = Math.random,
  landing: MarketingLanding = MARKETING_TREE_LANDING,
): { variant: MarketingTreeVariant; split: MarketingTreeSplit | null } {
  const forced = new URLSearchParams(search).get("v");
  if (isVariant(forced)) return { variant: forced, split: null };

  try {
    const saved = JSON.parse(localStorage.getItem(landing.splitKey) ?? "null") as Partial<MarketingTreeSplit> | null;
    if (saved && isVariant(saved.variant) && typeof saved.visitorId === "string" && UUID_RE.test(saved.visitorId)) {
      return { variant: saved.variant, split: { variant: saved.variant, visitorId: saved.visitorId } };
    }
  } catch { /* sin storage o JSON roto: se sortea de nuevo */ }

  const split: MarketingTreeSplit = { variant: random() < 0.5 ? "normal" : "pasos", visitorId: uuid() };
  try { localStorage.setItem(landing.splitKey, JSON.stringify(split)); } catch { /* sin storage: no pasa nada */ }
  return { variant: split.variant, split };
}

/** Cuenta la visita única en Supabase (un mismo visitorId no se repite). Nunca lanza: contar no puede romper la página. */
export function trackMarketingTreeVisit(split: MarketingTreeSplit, landing: MarketingLanding = MARKETING_TREE_LANDING): void {
  fetch(`${import.meta.env.VITE_SUPABASE_URL}/functions/v1/${landing.fn}`, {
    method: "POST",
    headers: { "Content-Type": "application/json", apikey: import.meta.env.VITE_SUPABASE_ANON_KEY },
    body: JSON.stringify({ action: "visit", variant: split.variant, visitor_id: split.visitorId }),
  }).catch(() => { /* no crítico */ });
}
