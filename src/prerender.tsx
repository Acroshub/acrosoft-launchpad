/**
 * HTML estático de las páginas que revisa Twilio (verificación toll-free). El sitio es una SPA: sin esto el servidor
 * entrega `<div id="root"></div>` y quien no ejecuta JavaScript (revisores automáticos) no ve el formulario de
 * opt-in ni las políticas. Lo usa scripts/prerender.mjs después de `vite build`; al cargar el JS, React lo reemplaza.
 * Solo sirve para páginas sin router, sesión ni acceso a `window` durante el render.
 */
import { renderToStaticMarkup } from "react-dom/server";
import { LEGAL } from "@/lib/legal";
import PrivacyPolicy from "@/pages/PrivacyPolicy";
import SmsReminders from "@/pages/SmsReminders";
import TermsAndConditions from "@/pages/TermsAndConditions";

export const prerenderedPages = () => [
  { path: LEGAL.smsSignupPath, title: `SMS Appointment Reminders · ${LEGAL.brand}`, html: renderToStaticMarkup(<SmsReminders />) },
  { path: LEGAL.privacyPath, title: `Privacy Policy · ${LEGAL.brand}`, html: renderToStaticMarkup(<PrivacyPolicy />) },
  { path: LEGAL.termsPath, title: `Terms and Conditions · ${LEGAL.brand}`, html: renderToStaticMarkup(<TermsAndConditions />) },
];
