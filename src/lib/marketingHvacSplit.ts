import { MARKETING_HVAC_LANDING } from "./marketingHvacConfig";
import { resolveMarketingTreeSplit, trackMarketingTreeVisit } from "./marketingTreeSplit";
import type { MarketingTreeSplit } from "./marketingTreeSplit";

// Split test de /marketing-hvac: igual que el de /marketing-tree (una pantalla «normal» vs. 3 pantallas «pasos», 50/50 en la misma URL, `?v=` para ver
// una versión sin contarla), pero con su propia memoria en el navegador y sus propias visitas (tabla marketing_hvac_split_visits vía
// marketing-hvac-request). La lógica es la misma que la de tree, así que solo se le pasa la landing.

export const MARKETING_HVAC_SPLIT_KEY = MARKETING_HVAC_LANDING.splitKey;

export const resolveMarketingHvacSplit = (
  search?: string,
  random?: () => number,
) => resolveMarketingTreeSplit(search, random, MARKETING_HVAC_LANDING);

export const trackMarketingHvacVisit = (split: MarketingTreeSplit) => trackMarketingTreeVisit(split, MARKETING_HVAC_LANDING);
