import { Suspense, lazy, useEffect, useState } from "react";
import { isEstimadosPreview } from "@/lib/estimadosPreview";
import { resolveMarketingTreeSplit, trackMarketingTreeVisit } from "@/lib/marketingTreeSplit";

// /marketing-tree — SPLIT TEST (2026-11-30): la landing de una sola pantalla y la de 3 pantallas se reparten el tráfico 50/50 en la misma URL, sin
// redirigir. Solo se descarga el código de la versión que tocó. Resultados: vista `marketing_tree_split_stats` en Supabase.
// Para ver cada una: /marketing-tree?v=normal y /marketing-tree?v=pasos (no cuentan para el test).
const MarketingTree = lazy(() => import("./MarketingTree.tsx"));
const MarketingTreeSteps = lazy(() => import("./MarketingTreeSteps.tsx"));

const IS_DEMO = isEstimadosPreview();

const MarketingTreeSplit = () => {
  const [{ variant, split }] = useState(() => resolveMarketingTreeSplit());

  useEffect(() => {
    if (split && !IS_DEMO) trackMarketingTreeVisit(split);
  }, [split]);

  const Page = variant === "pasos" ? MarketingTreeSteps : MarketingTree;
  return <Suspense fallback={null}><Page split={split ?? undefined} /></Suspense>;
};

export default MarketingTreeSplit;
