import { Suspense, lazy, useEffect, useState } from "react";
import { isEstimadosPreview } from "@/lib/estimadosPreview";
import { resolveMarketingCarpentrySplit, trackMarketingCarpentryVisit } from "@/lib/marketingCarpentrySplit";

// /carpentry — SPLIT TEST (igual que /marketing-tree): la landing de una sola pantalla y la de 3 pantallas se reparten el tráfico 50/50 en la misma
// URL, sin redirigir. Solo se descarga el código de la versión que tocó. Resultados: vista `marketing_carpentry_split_stats` en Supabase.
// Para ver cada una: /carpentry?v=normal y /carpentry?v=pasos (no cuentan para el test).
const MarketingCarpentry = lazy(() => import("./MarketingCarpentry.tsx"));
const MarketingCarpentrySteps = lazy(() => import("./MarketingCarpentrySteps.tsx"));

const IS_DEMO = isEstimadosPreview();

const MarketingCarpentrySplit = () => {
  const [{ variant, split }] = useState(() => resolveMarketingCarpentrySplit());

  useEffect(() => {
    if (split && !IS_DEMO) trackMarketingCarpentryVisit(split);
  }, [split]);

  const Page = variant === "pasos" ? MarketingCarpentrySteps : MarketingCarpentry;
  return <Suspense fallback={null}><Page split={split ?? undefined} /></Suspense>;
};

export default MarketingCarpentrySplit;
