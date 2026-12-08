// Constantes que comparte la landing de consultoría gratis para Tree Services (/consultoria-mkt-tree).
// Nacieron con el kit de anuncios, que ya no se vende.

/** Pixel de Meta de las landings de tree service (dado por Daniel el 2026-11-07). */
export const ESTIMADOS_PIXEL_ID: string = "1013028214851437";

/** Carpeta pública de las imágenes (public/estimados/). */
export const ESTIMADOS_IMG = "/estimados";

/**
 * Calendario de la llamada de regalo: el UUID o el slug de crm_calendar_config (lo que va en /book/<id>). Es el ÚNICO calendario del CRM de
 * la cuenta ADMIN de Acrosoft («Selecciona el día y la hora», 30 min, zona America/La_Paz, aviso mínimo de 6 h y reservas hasta 5 días
 * adelante); leído del CRM el 2026-11-07. El contacto y la cita quedan en la cuenta admin (dueña del calendario). El formulario vinculado
 * (Nombre, Correo, WhatsApp) no se muestra completo: aquí solo se pide el WhatsApp (ver `requireWhatsapp` en CalendarRenderer).
 * Vacío = la página no muestra el calendario (en producción dice «Calendario no disponible»; en desarrollo, un recuadro rotulado).
 */
export const ESTIMADOS_CALL_CALENDAR_ID: string = "24dab059-b724-4a13-b900-c2d73fc4438f";

/** Correo de contacto que se muestra en las landings de tree service. */
export const ESTIMADOS_SUPPORT_EMAIL = "daniel@acrosoftlabs.com";

/** Vista previa en producción sin reservar de verdad: `?demo=<esta clave>`. No abre nada que cueste ni contamine datos. */
export const ESTIMADOS_PREVIEW_KEY = "ceGRt0TW7Ec7qHteJuR4Fg";
