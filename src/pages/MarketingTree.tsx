import { useState } from "react";
import AcrosoftLogo from "@/components/shared/AcrosoftLogo";
import MarketingTreeLeadDialog from "@/components/marketing-tree/MarketingTreeLeadDialog";
import {
  CheckIcon, CrossIcon, MarketingTreeCta, MarketingTreeHead, MarketingTreeHero, useMarketingTreePage,
} from "@/components/marketing-tree/MarketingTreeShared";
import { MARKETING_TREE_COMPARISON } from "@/lib/marketingTreeConfig";
import type { MarketingTreeSplit } from "@/lib/marketingTreeSplit";

// /marketing-tree, versión «normal» del split test — UNA sola pantalla (sin scroll) para dueños de negocios de tree service en EE.UU.: titular, tabla
// «Otras agencias VS Agencia de Resultados» y un botón que abre un formulario de 1 paso. El pedido va a la Edge Function `marketing-tree-request` (contacto
// en el CRM del superadmin con la etiqueta marketing-tree + aviso push) y después la persona confirma por WhatsApp con sus datos ya escritos.
// Vista previa sin enviar nada: `?demo=1` (desarrollo) o `?demo=<ESTIMADOS_PREVIEW_KEY>` (producción). Nace con noindex como las demás landings.

/** `split` = la visita cuenta para el split test; sin él (vista previa con ?v=) nada se etiqueta. */
const MarketingTree = ({ split }: { split?: MarketingTreeSplit } = {}) => {
  const [open, setOpen] = useState(false);
  useMarketingTreePage(split?.variant);

  return (
    <>
      <MarketingTreeHead />

      <main className="mt-root">
        <div className="mt-wrap">
          <MarketingTreeHero />

          <table className="mt-table">
            <thead>
              <tr>
                <th scope="col" className="mt-others">Otras agencias</th>
                <th scope="col" className="mt-us"><div className="mt-brand"><AcrosoftLogo /></div><small>Agencia de resultados</small></th>
              </tr>
            </thead>
            <tbody>
              {MARKETING_TREE_COMPARISON.map((row) => (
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

      <MarketingTreeLeadDialog open={open} onOpenChange={setOpen} variant={split?.variant} />
    </>
  );
};

export default MarketingTree;
