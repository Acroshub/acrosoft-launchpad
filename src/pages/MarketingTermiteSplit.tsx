import { Suspense, lazy, useEffect, useState } from "react";
import { isEstimadosPreview } from "@/lib/estimadosPreview";
import { resolveMarketingTermiteSplit, trackMarketingTermiteVisit } from "@/lib/marketingTermiteSplit";

// /marketing-termite — SPLIT TEST (igual que /marketing-tree): la landing de una sola pantalla y la de 3 pantallas se reparten el tráfico 50/50 en la misma
// URL, sin redirigir. Solo se descarga el código de la versión que tocó. Resultados: vista `marketing_termite_split_stats` en Supabase.
// Para ver cada una: /marketing-termite?v=normal y /marketing-termite?v=pasos (no cuentan para el test).
const MarketingTermite = lazy(() => import("./MarketingTermite.tsx"));
const MarketingTermiteSteps = lazy(() => import("./MarketingTermiteSteps.tsx"));

const IS_DEMO = isEstimadosPreview();

const MarketingTermiteSplit = () => {
  const [{ variant, split }] = useState(() => resolveMarketingTermiteSplit());

  useEffect(() => {
    if (split && !IS_DEMO) trackMarketingTermiteVisit(split);
  }, [split]);

  const Page = variant === "pasos" ? MarketingTermiteSteps : MarketingTermite;
  return <Suspense fallback={null}><Page split={split ?? undefined} /></Suspense>;
};

export default MarketingTermiteSplit;
