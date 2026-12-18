import { useEffect } from "react";
import type { ReactNode } from "react";
import { GoogleLogo, MetaLogo } from "@/components/shared/PartnerBadgeLogos";
import WhatsAppIcon from "@/components/shared/WhatsAppIcon";
import { ChainsawIcon, FacebookLogo, InstagramLogo, TreeIcon, UsFlagIcon } from "@/components/marketing-tree/MarketingTreeIcons";
import { MT_CSS, MT_FONT_HREF } from "@/components/marketing-tree/marketingTreeStyles";
import { MARKETING_TREE_LANDING } from "@/lib/marketingTreeConfig";
import type { MarketingLanding, MarketingTreeVariant } from "@/lib/marketingTreeConfig";
import { isEstimadosPreview } from "@/lib/estimadosPreview";
import { initMetaPixel, trackMetaEvent } from "@/lib/metaPixel";
import { addNoindex } from "@/lib/noindex";
import { uuid } from "@/lib/uuid";

// Piezas comunes a las dos versiones de /marketing-tree (split test): la de una sola pantalla y la de pasos. /marketing-termite y /marketing-hvac también las usan (con su
// `landing`: título, pixel y eventos propios); el titular con sus iconos sí es distinto en cada una.

const IS_DEMO = isEstimadosPreview();

/** Título, noindex y pixel (PageView + ViewContent al cargar). Las dos versiones miden igual para que sean comparables. */
export function useMarketingTreePage(variant?: MarketingTreeVariant, landing: MarketingLanding = MARKETING_TREE_LANDING): void {
  useEffect(() => {
    document.title = landing.pageTitle;
    return addNoindex();
  }, []);

  useEffect(() => {
    if (IS_DEMO || !landing.pixelId) return;
    initMetaPixel(landing.pixelId);
    trackMetaEvent("PageView", undefined, undefined, landing.pixelId);
    trackMetaEvent("ViewContent", landing.eventParams(variant), uuid(), landing.pixelId);
  }, []);
}

/** Fuentes, noscript del pixel y CSS de la página. */
export const MarketingTreeHead = ({ landing = MARKETING_TREE_LANDING }: { landing?: MarketingLanding } = {}) => (
  <>
    <link rel="preconnect" href="https://fonts.googleapis.com" />
    <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
    <link href={MT_FONT_HREF} rel="stylesheet" />
    {!IS_DEMO && landing.pixelId && (
      <noscript><img height="1" width="1" style={{ display: "none" }} src={`https://www.facebook.com/tr?id=${landing.pixelId}&ev=PageView&noscript=1`} alt="" /></noscript>
    )}
    <style>{MT_CSS}</style>
  </>
);

/** Iconos, titular, logos y subtítulo. */
export const MarketingTreeHero = () => (
  <>
    <div className="mt-icons">
      <TreeIcon />
      <ChainsawIcon />
      <UsFlagIcon />
    </div>

    <h1>Anuncios en Facebook y Google para tu Tree Service <span className="mt-free">1 MES GRATIS</span></h1>

    <ul className="mt-logos" aria-label="Plataformas donde anunciamos">
      <li><MetaLogo /></li>
      <li><GoogleLogo /></li>
      <li><FacebookLogo /></li>
      <li><InstagramLogo /></li>
    </ul>

    <p className="mt-sub">El primer mes no pagas nuestro trabajo: solo la publicidad, directo a las redes.</p>
  </>
);

export const CrossIcon = (): ReactNode => <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>;
export const CheckIcon = (): ReactNode => <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 12.500l5 5L20 6.500" /></svg>;

/** Botón principal: abre el popup del formulario. */
export const MarketingTreeCta = ({ onClick }: { onClick: () => void }) => (
  <button type="button" className="mt-cta" onClick={onClick} aria-haspopup="dialog">
    <WhatsAppIcon />
    <span><b>Sí quiero más clientes</b><small>Mes gratis, sin contrato ni compromiso</small></span>
  </button>
);
