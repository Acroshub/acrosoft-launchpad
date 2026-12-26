import { GoogleLogo, MetaLogo } from "@/components/shared/PartnerBadgeLogos";
import { FacebookLogo, InstagramLogo, UsFlagIcon } from "@/components/marketing-tree/MarketingTreeIcons";
import { SawIcon, StairsIcon } from "@/components/marketing-carpentry/MarketingCarpentryIcons";

// Lo único de /carpentry que no es de /marketing-tree: iconos y titular. El resto (cabecera con pixel, tabla, botón, formulario) se importa de
// components/marketing-tree y recibe MARKETING_CARPENTRY_LANDING.

/** Iconos, titular, logos y subtítulo. Misma estructura y clases que MarketingTreeHero (el CSS es el mismo). */
export const MarketingCarpentryHero = () => (
  <>
    <div className="mt-icons">
      <StairsIcon />
      <SawIcon />
      <UsFlagIcon />
    </div>

    <h1>Anuncios en Facebook y Google para tu Finish Carpentry <span className="mt-free">1 MES GRATIS</span></h1>

    <ul className="mt-logos" aria-label="Plataformas donde anunciamos">
      <li><MetaLogo /></li>
      <li><GoogleLogo /></li>
      <li><FacebookLogo /></li>
      <li><InstagramLogo /></li>
    </ul>

    <p className="mt-sub">Escaleras, pisos y muebles. El primer mes solo pagas la publicidad, directo a las redes.</p>
  </>
);
