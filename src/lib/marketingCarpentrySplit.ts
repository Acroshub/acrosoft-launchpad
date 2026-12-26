import { MARKETING_CARPENTRY_LANDING } from "./marketingCarpentryConfig";
import { resolveMarketingTreeSplit, trackMarketingTreeVisit } from "./marketingTreeSplit";
import type { MarketingTreeSplit } from "./marketingTreeSplit";

// Split test de /carpentry: igual que el de /marketing-tree (una pantalla «normal» vs. 3 pantallas «pasos», 50/50 en la misma URL, `?v=` para ver
// una versión sin contarla), pero con su propia memoria en el navegador y sus propias visitas (tabla marketing_carpentry_split_visits vía
// marketing-carpentry-request). La lógica es la misma que la de tree, así que solo se le pasa la landing.

export const MARKETING_CARPENTRY_SPLIT_KEY = MARKETING_CARPENTRY_LANDING.splitKey;

export const resolveMarketingCarpentrySplit = (
  search?: string,
  random?: () => number,
) => resolveMarketingTreeSplit(search, random, MARKETING_CARPENTRY_LANDING);

export const trackMarketingCarpentryVisit = (split: MarketingTreeSplit) => trackMarketingTreeVisit(split, MARKETING_CARPENTRY_LANDING);
