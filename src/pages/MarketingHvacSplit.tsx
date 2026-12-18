import { Suspense, lazy, useEffect, useState } from "react";
import { isEstimadosPreview } from "@/lib/estimadosPreview";
import { resolveMarketingHvacSplit, trackMarketingHvacVisit } from "@/lib/marketingHvacSplit";

// /marketing-hvac — SPLIT TEST (igual que /marketing-tree): la landing de una sola pantalla y la de 3 pantallas se reparten el tráfico 50/50 en la misma
// URL, sin redirigir. Solo se descarga el código de la versión que tocó. Resultados: vista `marketing_hvac_split_stats` en Supabase.
// Para ver cada una: /marketing-hvac?v=normal y /marketing-hvac?v=pasos (no cuentan para el test).
const MarketingHvac = lazy(() => import("./MarketingHvac.tsx"));
const MarketingHvacSteps = lazy(() => import("./MarketingHvacSteps.tsx"));

const IS_DEMO = isEstimadosPreview();

const MarketingHvacSplit = () => {
  const [{ variant, split }] = useState(() => resolveMarketingHvacSplit());

  useEffect(() => {
    if (split && !IS_DEMO) trackMarketingHvacVisit(split);
  }, [split]);

  const Page = variant === "pasos" ? MarketingHvacSteps : MarketingHvac;
  return <Suspense fallback={null}><Page split={split ?? undefined} /></Suspense>;
};

export default MarketingHvacSplit;
