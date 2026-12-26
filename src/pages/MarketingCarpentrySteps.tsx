import { useState } from "react";
import AcrosoftLogo from "@/components/shared/AcrosoftLogo";
import MarketingTreeLeadDialog from "@/components/marketing-tree/MarketingTreeLeadDialog";
import {
  CheckIcon, CrossIcon, MarketingTreeCta, MarketingTreeHead, useMarketingTreePage,
} from "@/components/marketing-tree/MarketingTreeShared";
import { MTS_CSS } from "@/components/marketing-tree/marketingTreeStepsStyles";
import { MarketingCarpentryHero } from "@/components/marketing-carpentry/MarketingCarpentryShared";
import { MARKETING_CARPENTRY_COMPARISON, MARKETING_CARPENTRY_LANDING } from "@/lib/marketingCarpentryConfig";
import type { MarketingTreeSplit } from "@/lib/marketingTreeSplit";

// /carpentry, versión «pasos» del split test (copia de MarketingTreeSteps): lo mismo que la de una pantalla, repartido en 3. 1) titular y oferta;
// 2) solo lo que hacen otras agencias; 3) esa lista más la de Acros Software y el botón que abre el mismo formulario. Cada pantalla cabe sin scroll.

const SCREENS = 3;

const OthersCard = () => (
  <section className="mts-card mt-others" aria-label="Otras agencias">
    <h2>Otras agencias</h2>
    <ul>
      {MARKETING_CARPENTRY_COMPARISON.map((row) => <li key={row.others} className="mt-cell"><CrossIcon /><span>{row.others}</span></li>)}
    </ul>
  </section>
);

const UsCard = () => (
  <section className="mts-card mt-us" aria-label="Acros Software, agencia de resultados">
    <h2><span className="mt-brand"><AcrosoftLogo /></span><small>Agencia de resultados</small></h2>
    <ul>
      {MARKETING_CARPENTRY_COMPARISON.map((row) => <li key={row.us} className="mt-cell"><CheckIcon /><span>{row.us}</span></li>)}
    </ul>
  </section>
);

/** `split` = la visita cuenta para el split test; sin él (vista previa con ?v=) nada se etiqueta. */
const MarketingCarpentrySteps = ({ split }: { split?: MarketingTreeSplit } = {}) => {
  const [screen, setScreen] = useState(0);
  const [open, setOpen] = useState(false);
  useMarketingTreePage(split?.variant, MARKETING_CARPENTRY_LANDING);

  const progress = Math.round(((screen + 1) / SCREENS) * 100);
  const next = () => setScreen((s) => Math.min(s + 1, SCREENS - 1));

  return (
    <>
      <MarketingTreeHead landing={MARKETING_CARPENTRY_LANDING} />
      <style>{MTS_CSS}</style>

      <main className="mt-root mts" data-testid="steps-root" data-screen={screen}>
        <div className="mts-top" role="progressbar" aria-label="Avance" aria-valuemin={0} aria-valuemax={100} aria-valuenow={progress}><i style={{ width: `${progress}%` }} /></div>

        {/* La `key` vuelve a montar la pantalla para que entre con su animación. */}
        <div key={screen} className={`mt-wrap mts-screen mts-screen-${screen}`}>
          {screen === 0 && (
            <>
              <MarketingCarpentryHero />
              <button type="button" className="mt-cta mts-next" onClick={next}><b>Quiero mi mes gratis →</b></button>
            </>
          )}

          {screen === 1 && (
            <>
              <OthersCard />
              <button type="button" className="mt-cta mts-next" onClick={next}><b>Ver la diferencia →</b></button>
            </>
          )}

          {screen === 2 && (
            <>
              <div className="mts-pair">
                <OthersCard />
                <UsCard />
              </div>
              <MarketingTreeCta onClick={() => setOpen(true)} />
            </>
          )}
        </div>
      </main>

      <MarketingTreeLeadDialog open={open} onOpenChange={setOpen} variant={split?.variant} landing={MARKETING_CARPENTRY_LANDING} />
    </>
  );
};

export default MarketingCarpentrySteps;
