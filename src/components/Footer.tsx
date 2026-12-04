import AcrosoftLogo from "./shared/AcrosoftLogo";
import { LEGAL } from "@/lib/legal";

/**
 * Pie del sitio de Acros Software. Los enlaces legales apuntan a las páginas en inglés (Privacy Policy, Terms y alta de
 * SMS), y se muestran el nombre legal y la dirección de la LLC: es lo que revisa Twilio en la verificación toll-free y
 * tiene que coincidir con lo declarado ahí (ver src/lib/legal.ts).
 */
const muted = { color: "rgba(20,22,31,0.55)" };

const Footer = () => (
  <footer className="py-12 border-t font-opensans" style={{ borderColor: "rgba(20,22,31,0.08)" }}>
    <div className="container mx-auto px-4 flex flex-col sm:flex-row items-center justify-between gap-6">
      <AcrosoftLogo size="sm" />

      <div className="flex flex-wrap justify-center items-center gap-x-5 gap-y-2">
        <a href={LEGAL.privacyPath} className="text-xs font-medium transition-colors" style={muted}>
          Privacy Policy
        </a>
        <a href={LEGAL.termsPath} className="text-xs font-medium transition-colors" style={muted}>
          Terms and Conditions
        </a>
        <a href={LEGAL.smsSignupPath} className="text-xs font-medium transition-colors" style={muted}>
          SMS Reminders
        </a>
        <a href="/login" className="text-xs font-medium transition-colors" style={muted}>
          Iniciar sesión
        </a>
      </div>

      <div className="text-xs font-medium text-center sm:text-right space-y-1" style={{ color: "rgba(20,22,31,0.4)" }}>
        <p>© {new Date().getFullYear()} {LEGAL.legalName}. Todos los derechos reservados.</p>
        <p>{LEGAL.address}</p>
        <p>
          <a href={`mailto:${LEGAL.supportEmail}`} className="underline underline-offset-2">{LEGAL.supportEmail}</a>
        </p>
      </div>
    </div>
  </footer>
);

export default Footer;
