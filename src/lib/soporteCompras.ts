/** WhatsApp para quien compró un producto digital y necesita recuperar su descarga o su acceso. */
export const SOPORTE_COMPRAS_WHATSAPP = "59157697071";
export const SOPORTE_COMPRAS_WHATSAPP_LABEL = "+591 57697071";

export function soporteComprasUrl(mensaje = "Hola, compré un producto en Acrosoft y necesito recuperar mi descarga."): string {
  return `https://wa.me/${SOPORTE_COMPRAS_WHATSAPP}?text=${encodeURIComponent(mensaje)}`;
}
