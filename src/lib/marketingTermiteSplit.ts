import { MARKETING_TERMITE_LANDING } from "./marketingTermiteConfig";
import { resolveMarketingTreeSplit, trackMarketingTreeVisit } from "./marketingTreeSplit";
import type { MarketingTreeSplit } from "./marketingTreeSplit";

// Split test de /marketing-termite: igual que el de /marketing-tree (una pantalla «normal» vs. 3 pantallas «pasos», 50/50 en la misma URL, `?v=` para ver
// una versión sin contarla), pero con su propia memoria en el navegador y sus propias visitas (tabla marketing_termite_split_visits vía
// marketing-termite-request). La lógica es la misma que la de tree, así que solo se le pasa la landing.

export const MARKETING_TERMITE_SPLIT_KEY = MARKETING_TERMITE_LANDING.splitKey;

export const resolveMarketingTermiteSplit = (
  search?: string,
  random?: () => number,
) => resolveMarketingTreeSplit(search, random, MARKETING_TERMITE_LANDING);

export const trackMarketingTermiteVisit = (split: MarketingTreeSplit) => trackMarketingTreeVisit(split, MARKETING_TERMITE_LANDING);
