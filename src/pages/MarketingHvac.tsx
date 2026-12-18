import { useState } from "react";
import AcrosoftLogo from "@/components/shared/AcrosoftLogo";
import MarketingTreeLeadDialog from "@/components/marketing-tree/MarketingTreeLeadDialog";
import {
  CheckIcon, CrossIcon, MarketingTreeCta, MarketingTreeHead, useMarketingTreePage,
} from "@/components/marketing-tree/MarketingTreeShared";
import { MarketingHvacHero } from "@/components/marketing-hvac/MarketingHvacShared";
import { MARKETING_HVAC_COMPARISON, MARKETING_HVAC_LANDING } from "@/lib/marketingHvacConfig";
import type { MarketingTreeSplit } from "@/lib/marketingTreeSplit";

// /marketing-hvac, versión «normal» del split test — copia de /marketing-tree para dueños de negocios de HVAC: UNA sola pantalla (sin scroll)
// con titular, tabla «Otras agencias VS Agencia de Resultados» y un botón que abre el MISMO formulario de 1 paso. El pedido va a la Edge Function
// `marketing-hvac-request` (contacto en el CRM del superadmin con la etiqueta marketing-hvac + aviso push) y después la persona confirma por WhatsApp.
// Vista previa sin enviar nada: `?demo=1` (desarrollo) o `?demo=<ESTIMADOS_PREVIEW_KEY>` (producción). Nace con noindex como las demás landings.

/** `split` = la visita cuenta para el split test; sin él (vista previa con ?v=) nada se etiqueta. */
const MarketingHvac = ({ split }: { split?: MarketingTreeSplit } = {}) => {
  const [open, setOpen] = useState(false);
  useMarketingTreePage(split?.variant, MARKETING_HVAC_LANDING);

  return (
    <>
      <MarketingTreeHead landing={MARKETING_HVAC_LANDING} />

      <main className="mt-root">
        <div className="mt-wrap">
          <MarketingHvacHero />

          <table className="mt-table">
            <thead>
              <tr>
                <th scope="col" className="mt-others">Otras agencias</th>
                <th scope="col" className="mt-us"><div className="mt-brand"><AcrosoftLogo /></div><small>Agencia de resultados</small></th>
              </tr>
            </thead>
            <tbody>
              {MARKETING_HVAC_COMPARISON.map((row) => (
                <tr key={row.us}>
                  <td className="mt-others"><div className="mt-cell"><CrossIcon /><span>{row.others}</span></div></td>
                  <td className="mt-us"><div className="mt-cell"><CheckIcon /><span>{row.us}</span></div></td>
                </tr>
              ))}
            </tbody>
          </table>

          <MarketingTreeCta onClick={() => setOpen(true)} />
        </div>
      </main>

      <MarketingTreeLeadDialog open={open} onOpenChange={setOpen} variant={split?.variant} landing={MARKETING_HVAC_LANDING} />
    </>
  );
};

export default MarketingHvac;
