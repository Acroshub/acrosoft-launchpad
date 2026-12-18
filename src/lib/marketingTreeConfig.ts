import { CONSULTORIA_TREE_PIXEL_ID } from "./consultoriaTreeConfig";

// Configuración de la landing /marketing-tree: anuncios en Facebook y Google para negocios de tree service en EE.UU., con 1 mes gratis. Una sola pantalla
// (titular, tabla comparativa y botón); el botón abre un formulario de 1 paso que va a la Edge Function `marketing-tree-request` (contacto en el CRM del
// superadmin + aviso push) y después la persona confirma por WhatsApp con sus datos ya escritos, igual que /website-tree.

export const MARKETING_TREE_PATH = "/marketing-tree";
export const MARKETING_TREE_SLUG = "marketing-tree";
export const MARKETING_TREE_FN = "marketing-tree-request";

/** Pixel de Meta: el mismo de las demás landings de tree service. Eventos: PageView y ViewContent al cargar, y Lead al guardar el formulario. */
export const MARKETING_TREE_PIXEL_ID: string = CONSULTORIA_TREE_PIXEL_ID;

/** WhatsApp al que llegan los datos (solo dígitos, con código de país: +591 57697071, el mismo de la website gratis). */
export const MARKETING_TREE_WHATSAPP = "59157697071";

/** Prefijo inicial del teléfono: Estados Unidos. */
export const MARKETING_TREE_DIAL = "+1";

/** Filas de la tabla comparativa (cada fila enfrenta a las otras agencias con la nuestra). Versión corta pedida por Daniel: una idea por celda. */
export const MARKETING_TREE_COMPARISON: { others: string; us: string }[] = [
  { others: "“Prueban” estrategias con tu dinero", us: "1 estrategia ya comprobada" },
  { others: "Casi nunca cambian tus anuncios", us: "Anuncios nuevos cada semana" },
  { others: "Cobran aunque no te lleguen clientes", us: "Luego pagas solo si traemos clientes" },
];

export interface MarketingTreeForm {
  name: string;
  business: string;
  /** Ciudad, estado y ZIP en un solo campo de texto libre. */
  location: string;
  whatsapp: string;
}

export const emptyMarketingTreeForm = (): MarketingTreeForm => ({ name: "", business: "", location: "", whatsapp: "" });

const PHONE_RE = /^[+\d\s\-().]{5,30}$/;

/** Devuelve el primer problema (para mostrarlo) o null si los 4 datos están bien. La ubicación no exige formato (basta con escribir algo): así no se pierden contactos. */
export function validateMarketingTreeForm(f: MarketingTreeForm): string | null {
  if (f.name.trim().length < 3) return "Escribe tu nombre y apellido";
  if (!f.business.trim()) return "Escribe el nombre de tu negocio";
  if (f.location.trim().length < 3) return "Escribe tu ciudad, estado y ZIP code";
  // El valor llega como «+1 713 555 0101»: se exigen al menos 7 dígitos SIN contar el prefijo del país.
  const phone = f.whatsapp.trim();
  const national = phone.replace(/^\+\d+\s*/, "").replace(/\D/g, "");
  if (!PHONE_RE.test(phone) || national.length < 7) return "Escribe tu número de WhatsApp completo";
  return null;
}

/** Cuerpo que recibe la Edge Function (ver parseMarketingTreeRequest en supabase/functions/_shared/marketing-tree.ts). */
export function buildMarketingTreeBody(f: MarketingTreeForm) {
  return { name: f.name.trim(), business: f.business.trim(), location: f.location.trim(), whatsapp: f.whatsapp.trim() };
}

/** Mensaje que la persona envía por WhatsApp con los datos que llenó. */
export function marketingTreeWhatsappMessage(f: MarketingTreeForm): string {
  const b = buildMarketingTreeBody(f);
  return [
    "Hola, sí quiero más clientes para mi negocio de tree service (1 mes gratis de marketing)",
    "",
    `Nombre: ${b.name}`,
    `Negocio: ${b.business}`,
    `Ciudad, Estado y ZIP: ${b.location}`,
    `WhatsApp: ${b.whatsapp}`,
  ].join("\n");
}

export function marketingTreeWhatsappUrl(f: MarketingTreeForm): string {
  return `https://wa.me/${MARKETING_TREE_WHATSAPP}?text=${encodeURIComponent(marketingTreeWhatsappMessage(f))}`;
}

/** Versiones del split test: «normal» (una sola pantalla) y «pasos» (3 pantallas). */
export type MarketingTreeVariant = "normal" | "pasos";

export function marketingTreeEventParams(variant?: MarketingTreeVariant) {
  return {
    content_name: "Marketing para negocios de tree service · 1 mes gratis",
    content_ids: [MARKETING_TREE_SLUG],
    content_category: "marketing",
    // Split test: Meta puede separar visitas y leads por versión. En la vista previa con ?v= no se manda.
    ...(variant ? { ab_variant: variant } : {}),
  };
}

/**
 * Lo que cambia de una landing de marketing a otra (tree service, termite tenting…): el formulario, el split test y el diálogo son los mismos y reciben esto.
 * Para /marketing-tree es MARKETING_TREE_LANDING (el valor por defecto de todo lo que lo pide).
 */
export interface MarketingLanding {
  /** Edge Function que guarda los pedidos y cuenta las visitas del split test. */
  fn: string;
  pixelId: string;
  /** Título de la pestaña. */
  pageTitle: string;
  /** Clave de localStorage donde cada visitante recuerda la versión del split test que le tocó. */
  splitKey: string;
  /** Ejemplo del campo «Nombre del Negocio». */
  businessPlaceholder: string;
  eventParams: (variant?: MarketingTreeVariant) => Record<string, unknown>;
  whatsappUrl: (f: MarketingTreeForm) => string;
  /** Manda el evento Contact del pixel cuando la persona toca «Confirmar» por WhatsApp (una vez). Tree y termite no lo usan. */
  contactEvent?: boolean;
}

export const MARKETING_TREE_LANDING: MarketingLanding = {
  fn: MARKETING_TREE_FN,
  pixelId: MARKETING_TREE_PIXEL_ID,
  pageTitle: "Anuncios en Facebook y Google para Tree Service | 1 mes gratis",
  splitKey: "mt_split_v1",
  businessPlaceholder: "Ej: Ramírez Tree Service",
  eventParams: marketingTreeEventParams,
  whatsappUrl: marketingTreeWhatsappUrl,
};
