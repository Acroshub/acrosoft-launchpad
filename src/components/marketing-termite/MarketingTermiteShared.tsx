import { GoogleLogo, MetaLogo } from "@/components/shared/PartnerBadgeLogos";
import { FacebookLogo, InstagramLogo, UsFlagIcon } from "@/components/marketing-tree/MarketingTreeIcons";
import { TentHouseIcon, TermiteIcon } from "@/components/marketing-termite/MarketingTermiteIcons";

// Lo único de /marketing-termite que no es de /marketing-tree: iconos y titular. El resto (cabecera con pixel, tabla, botón, formulario) se importa de
// components/marketing-tree y recibe MARKETING_TERMITE_LANDING.

/** Iconos, titular, logos y subtítulo. Misma estructura y clases que MarketingTreeHero (el CSS es el mismo). */
export const MarketingTermiteHero = () => (
  <>
    <div className="mt-icons">
      <TentHouseIcon />
      <TermiteIcon />
      <UsFlagIcon />
    </div>

    <h1>Anuncios en Facebook y Google para tu Termite Tenting <span className="mt-free">1 MES GRATIS</span></h1>

    <ul className="mt-logos" aria-label="Plataformas donde anunciamos">
      <li><MetaLogo /></li>
      <li><GoogleLogo /></li>
      <li><FacebookLogo /></li>
      <li><InstagramLogo /></li>
    </ul>

    <p className="mt-sub">El primer mes no pagas nuestro trabajo: solo la publicidad, directo a las redes.</p>
  </>
);
