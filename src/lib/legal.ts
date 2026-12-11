/**
 * Datos legales que aparecen en las páginas públicas (Privacy Policy, Terms & Conditions), en el pie del sitio y
 * en el consentimiento de SMS. Están aquí, en un solo lugar, porque tienen que coincidir EXACTO con lo que se
 * declare en la verificación toll-free de Twilio (nombre legal, dirección, correo, URLs). Twilio rechazó la primera
 * solicitud (30474 / 30499) porque las páginas describían una plataforma que envía SMS «en nombre de» otros negocios:
 * el negocio final que envía es Acros Software LLC, a SUS PROPIOS contactos. Desde 2026-12-11 eso incluye las citas
 * agendadas en las páginas de reserva de las subcuentas: las subcuentas son de Acros Software (organizan sus
 * contactos), y quien reserva en cualquiera de ellas queda como contacto de Acros Software LLC.
 * Si cambias estos textos, actualiza también la verificación toll-free en Twilio para que coincida.
 */
export const LEGAL = {
  /** Nombre comercial con el que se identifica el remitente de los SMS. */
  brand: "Acros Software",
  /** Nombre legal registrado (el mismo de la LLC, del EIN y de la verificación de Twilio). */
  legalName: "Acros Software LLC",
  /** Dirección registrada de la LLC, igual que en la verificación de Twilio. */
  address: "2 S Biscayne Boulevard, Ste 32000 #7240, Miami, FL 33131, United States",
  /** Teléfono de contacto del negocio, igual que en la verificación de Twilio. */
  phone: "+591 68484191",
  phoneHref: "tel:+59168484191",
  website: "https://acrossoftware.com",
  /** Correo de contacto/soporte que ve el público (HELP, solicitudes de datos). */
  supportEmail: "soporte@acrossoftware.com",
  /** Fecha de la última actualización de las páginas legales en inglés. */
  updated: "December 11, 2026",
  privacyPath: "/privacy-policy",
  termsPath: "/terms-and-conditions",
  /** Página pública con el formulario de alta de SMS (la que se le muestra a Twilio como prueba de consentimiento). */
  smsSignupPath: "/sms-reminders",
} as const;

/** Qué tipo de citas cubren los SMS. Se repite igual en la página de alta, los términos y la privacidad. */
export const SMS_APPOINTMENT_TYPES = "consultations, onboarding calls, project meetings and service appointments";

/** Texto EXACTO del consentimiento en /sms-reminders. Se muestra junto al checkbox y se guarda tal cual como prueba. */
export const SMS_SIGNUP_CONSENT =
  `I agree to receive appointment confirmation and reminder text messages (SMS) from ${LEGAL.legalName} about appointments I schedule through ${LEGAL.brand} booking pages. Message frequency varies. Message and data rates may apply. Reply STOP to opt out, HELP for help.`;

/** Mensaje de ejemplo que se muestra en /sms-reminders. Usar los mismos ejemplos en la verificación de Twilio. */
// Mismo formato que arma el motor (smsBody en supabase/functions/_shared/automation-core.ts): pie con el
// remitente en todos y «Reply STOP to opt out.» solo en el primero que recibe cada número.
export const SMS_SAMPLE_MESSAGES = [
  `Your consultation is confirmed for Tue, Dec 9 at 10:00 AM ET.\n\n— Reminders by Acros Software. Reply STOP to opt out.`,
  `Reminder: your service appointment is tomorrow at 10:00 AM ET.\n\n— Reminders by Acros Software`,
] as const;
