/**
 * Alta de una cuenta SaaS desde la ficha del contacto: perfil, servicios y calendario salen de «Onboarding Acros».
 *
 * Cuenta solo con número (createPhoneAccount): Supabase Auth necesita un email y no hay proveedor de teléfono, así que
 * se crea con un email interno que no recibe nada. El número queda en el perfil del negocio, que es de donde lo lee
 * login_email_for_phone (ver 20261123_login_by_phone.sql). Nace con una contraseña aleatoria que nadie conoce: el
 * superadmin entra con «Acceder al CRM».
 */

// deno-lint-ignore no-explicit-any
type Supabase = any;

export const PHONE_ACCOUNT_DOMAIN = "acrosoftlabs.com";
/** Fila de crm_forms con slug «onboarding-acros» (mismo id que src/lib/onboardingDoc.ts). */
const ONBOARDING_FORM_ID = "2b6d1dae-110e-4e23-9442-540210d4d03d";

export class SaasAccountError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
  }
}

/** Dígitos del número, o null si no sirve para entrar (vacío, muy corto/largo o un BSUID de WhatsApp). */
export function phoneDigits(phone: string | null | undefined): string | null {
  const value = (phone ?? "").trim();
  if (/[a-z]/i.test(value)) return null;
  const digits = value.replace(/\D/g, "");
  return digits.length >= 7 && digits.length <= 15 ? digits : null;
}

/** Email interno de la cuenta: «gh-tree-services.17815550100@acrosoftlabs.com». */
export function phoneAccountEmail(name: string, digits: string): string {
  return `${slugify(name) || "cliente"}.${digits}@${PHONE_ACCOUNT_DOMAIN}`;
}

function slugify(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+/, "")
    .slice(0, 30)
    .replace(/-+$/, "");
}

const text = (v: unknown): string => (typeof v === "string" ? v.trim() : "");

/** Sitio o perfil escrito a mano («www.negocio.com») como URL válida para el perfil; null si no parece una. */
const toUrl = (v: unknown): string | null => {
  const value = text(v);
  if (!value || /\s/.test(value) || !value.includes(".")) return null;
  return /^https?:\/\//i.test(value) ? value : `https://${value}`;
};

/** Lo que el contacto escribió en «Onboarding Acros», si lo llenó, ya con la forma de las tablas del CRM. */
export function onboardingSeed(customFields: unknown) {
  const form = (customFields as Record<string, unknown> | null)?.[ONBOARDING_FORM_ID] as Record<string, unknown> | undefined;
  // El horario solo sirve si tiene la forma de crm_calendar_config.availability: un objeto por día con sus franjas.
  const raw = form?.["ob-schedule"] as Record<string, { slots?: unknown }> | undefined;
  const isSchedule = !!raw && typeof raw === "object" && "Lun" in raw && Object.values(raw).every((d) => Array.isArray(d?.slots));

  const [firstName, ...lastName] = text(form?.["ob-contact-name"]).split(/\s+/);
  const profile = Object.fromEntries(
    Object.entries({
      first_name: firstName,
      last_name: lastName.join(" "),
      city: text(form?.["ob-city"]),
      website: toUrl(form?.["ob-website"]),
      facebook: toUrl(form?.["ob-fb-page-link"]),
    }).filter(([, value]) => !!value),
  ) as Record<string, string>;

  const rawServices = form?.["ob-services"];
  const services = Array.isArray(rawServices)
    ? rawServices.map((s) => text((s as { name?: unknown } | null)?.name)).filter(Boolean)
    : [];

  return {
    businessName: text(form?.["ob-name"]) || null,
    schedule: isSchedule ? (raw as Record<string, unknown>) : null,
    services,
    profile,
  };
}

export type SaasContact = { name: string; phone: string | null; user_id?: string; custom_fields?: unknown };

/**
 * Respuestas de «Onboarding Acros» del contacto. El formulario no pide email, así que muchas veces el envío queda en OTRA ficha:
 * si esta no lo tiene, se usa el envío más reciente de la misma cuenta con el mismo teléfono (misma regla que src/lib/onboardingDoc.ts).
 */
export async function findOnboardingFields(supabase: Supabase, contact: SaasContact): Promise<unknown> {
  const own = contact.custom_fields as Record<string, unknown> | null | undefined;
  const key = (phone: string | null) => {
    const digits = (phone ?? "").replace(/\D/g, "");
    return digits.length < 8 ? "" : digits.slice(-10);
  };
  if (own?.[ONBOARDING_FORM_ID] || !contact.user_id || !key(contact.phone)) return own ?? null;

  const { data, error } = await supabase
    .from("crm_contacts")
    .select("phone, custom_fields")
    .eq("user_id", contact.user_id)
    .contains("custom_fields", { [ONBOARDING_FORM_ID]: {} })
    .order("created_at", { ascending: false });
  if (error) {
    console.error("Onboarding lookup (non-fatal):", error);
    return own ?? null;
  }
  const rows = (data ?? []) as { phone: string | null; custom_fields: unknown }[];
  return rows.find((row) => key(row.phone) === key(contact.phone))?.custom_fields ?? own ?? null;
}

export type SeededBusiness = { businessName: string; schedule: Record<string, unknown> | null; services: string[] };

/**
 * Perfil del negocio de una cuenta nueva. No pisa un perfil que ya exista (solo completa el número de acceso
 * si faltaba). No crea servicios: son solo del superadmin.
 */
export async function seedBusiness(
  supabase: Supabase,
  { userId, contact, fields }: {
    userId: string;
    contact: SaasContact;
    fields: { contact_phone?: string; contact_email?: string; timezone?: string };
  },
): Promise<SeededBusiness> {
  const seed = onboardingSeed(await findOnboardingFields(supabase, contact));
  const businessName = seed.businessName ?? contact.name;

  const { data: profile, error: profileErr } = await supabase
    .from("crm_business_profile")
    .select("id, contact_phone")
    .eq("user_id", userId)
    .maybeSingle();
  if (profileErr) throw profileErr;

  if (!profile) {
    const { error } = await supabase.from("crm_business_profile").insert({
      user_id: userId,
      business_name: businessName,
      ...seed.profile,
      ...Object.fromEntries(Object.entries(fields).filter(([, value]) => !!value)),
      color_primary: "#2563EB",
      color_secondary: "#1E40AF",
      color_accent: "#DBEAFE",
    });
    if (error) throw error;
  } else if (fields.contact_phone && !profile.contact_phone) {
    const { error } = await supabase.from("crm_business_profile").update({ contact_phone: fields.contact_phone }).eq("id", profile.id);
    if (error) throw error;
  }

  return { businessName, schedule: seed.schedule, services: seed.services };
}

/**
 * Crea (o retoma, si un intento anterior quedó a medias) el usuario de Auth y su perfil de negocio.
 * No toca crm_saas_access ni crm_client_accounts: eso lo hace quien llama.
 */
export async function createPhoneAccount(
  supabase: Supabase,
  { contact, adminUserId, timezone }: { contact: SaasContact; adminUserId: string; timezone?: string },
): Promise<{ userId: string; email: string; phoneLoginReady: boolean } & SeededBusiness> {
  const digits = phoneDigits(contact.phone);
  if (!digits) throw new SaasAccountError("El contacto no tiene un número de teléfono válido", 400);
  const phone = contact.phone!.trim();
  const email = phoneAccountEmail(contact.name, digits);

  const resolveLogin = async (): Promise<string | null> => {
    const { data, error } = await supabase.rpc("login_email_for_phone", { p_digits: digits });
    if (error) throw error;
    return (data as string | null) ?? null;
  };

  // Un número que ya abre otra cuenta no se reutiliza: quedaría ambiguo y ninguna de las dos podría entrar con él.
  const owner = await resolveLogin();
  if (owner && owner !== email) {
    throw new SaasAccountError(`El número ${phone} ya se usa para entrar a otra cuenta. Cambia el número del contacto.`, 409);
  }

  let userId: string;
  const { data: created, error: createErr } = await supabase.auth.admin.createUser({
    email,
    password: `Aa1!${crypto.randomUUID()}`,
    email_confirm: true,
    user_metadata: { full_name: contact.name, account_type: "saas_client", admin_user_id: adminUserId },
  });

  if (createErr) {
    const exists = createErr.code === "email_exists" || /already (been )?registered/i.test(createErr.message ?? "");
    if (!exists) throw createErr;

    const { data: existingId, error: rpcErr } = await supabase.rpc("get_user_id_by_email", { lookup_email: email });
    if (rpcErr || !existingId) throw new SaasAccountError("La cuenta ya existe pero no se pudo recuperar", 409);

    const { data: linked, error: linkedErr } = await supabase
      .from("crm_client_accounts")
      .select("id")
      .eq("client_user_id", existingId)
      .limit(1);
    if (linkedErr) throw linkedErr;
    if (linked?.length) {
      throw new SaasAccountError("Ya hay una cuenta SaaS con este nombre y número en otro contacto", 409);
    }
    userId = existingId as string;
  } else {
    userId = created.user.id;
  }

  // El perfil es lo que permite entrar con el número, así que aquí un fallo sí corta la activación.
  const seeded = await seedBusiness(supabase, { userId, contact, fields: { contact_phone: phone, timezone } });

  // false = el número además está repetido en otras cuentas (la función de login falla cerrado).
  return { userId, email, phoneLoginReady: (await resolveLogin()) === email, ...seeded };
}

export const DEFAULT_CALENDAR_TIMEZONE = "America/New_York";

export function safeTimezone(timezone: unknown): string {
  if (typeof timezone !== "string" || !timezone) return DEFAULT_CALENDAR_TIMEZONE;
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: timezone });
    return timezone;
  } catch {
    return DEFAULT_CALENDAR_TIMEZONE;
  }
}

const BOOKING_FORM_FIELDS = [
  { id: "field_name", type: "text", label: "Name", required: true },
  { id: "field_phone", type: "phone", label: "Phone Number", required: true },
  { id: "field_street", type: "text", label: "Street Address", required: true },
  { id: "field_city", type: "text", label: "City", required: true },
  { id: "field_state", type: "text", label: "State", required: true },
  { id: "field_zip", type: "text", label: "ZIP Code", required: true },
];

/**
 * Calendario público de reservas en inglés, con su formulario y los SMS de citas encendidos (casilla de consentimiento en
 * la reserva). Se reserva con 12 horas de anticipación y hasta 7 días a futuro.
 * Sin horario del onboarding queda el de la base (lunes a viernes, 9 a 6). Si la cuenta ya tiene calendario, no crea otro.
 */
export async function createBookingCalendar(
  supabase: Supabase,
  { userId, businessName, schedule, timezone }:
    { userId: string; businessName: string; schedule: Record<string, unknown> | null; timezone: string },
): Promise<{ id: string; slug: string | null }> {
  const { data: existing, error: existingErr } = await supabase
    .from("crm_calendar_config").select("id, slug").eq("user_id", userId).limit(1);
  if (existingErr) throw existingErr;
  if (existing?.length) return existing[0];

  // Un intento anterior pudo dejar el formulario creado: se reutiliza.
  const { data: forms, error: formsErr } = await supabase
    .from("crm_forms").select("id").eq("user_id", userId).eq("is_basic_form", true).limit(1);
  if (formsErr) throw formsErr;
  let formId: string | undefined = forms?.[0]?.id;
  if (!formId) {
    const { data, error } = await supabase.from("crm_forms").insert({
      user_id: userId,
      name: "Basic Calendar Form",
      fields: BOOKING_FORM_FIELDS,
      submit_label: "Confirm booking",
      success_action: "popup",
      success_message: "Your appointment has been booked!",
      success_image: "icon",
      is_basic_form: true,
      language: "en",
    }).select("id").single();
    if (error) throw error;
    formId = data.id;
  }

  const base = slugify(businessName) || "booking";
  // El slug es único entre todos los negocios: si está tomado se le agrega un sufijo.
  const slugs = [base, `${base}-2`, `${base}-${crypto.randomUUID().slice(0, 6)}`];
  let lastError: unknown;
  for (const slug of slugs) {
    const { data, error } = await supabase.from("crm_calendar_config").insert({
      user_id: userId,
      name: "Book your appointment",
      slug,
      linked_form_id: formId,
      language: "en",
      timezone,
      duration_min: 60,
      buffer_min: 0,
      schedule_interval: 60,
      min_advance_hours: 12,
      max_future_days: 7,
      // Las automatizaciones de la cuenta (ver saas-automations.ts) mandan la confirmación y el recordatorio por SMS
      // a quien marque la casilla al reservar.
      sms_reminders_enabled: true,
      ...(schedule ? { availability: schedule } : {}),
    }).select("id, slug").single();
    if (!error) return data;
    if (error.code !== "23505") throw error;
    lastError = error;
  }
  throw lastError;
}

const LEGAL_SUFFIX = /^(llc|l\.l\.c|inc|corp|corporation|co|company|ltd|pllc|lp)\.?$/i;

/**
 * Contraseña del link público del calendario: el nombre del negocio todo junto, con la primera letra en mayúscula y el
 * resto en minúscula, sin acentos ni la forma legal («Geo tree service» → «Geotreeservice», «Elyer Home Services LLC» →
 * «Elyerhomeservices»). Si queda más corta que el mínimo de 6, se completa con «calendar».
 */
export function calendarViewPassword(businessName: string): string {
  const words = businessName.normalize("NFD").replace(/[̀-ͯ]/g, "").split(/[^A-Za-z0-9.]+/).filter(Boolean);
  while (words.length > 1 && LEGAL_SUFFIX.test(words[words.length - 1])) words.pop();
  let alias = words.join("").replace(/[^A-Za-z0-9]/g, "").toLowerCase().slice(0, 40);
  if (alias.length < 6) alias = `${alias}calendar`;
  return alias.charAt(0).toUpperCase() + alias.slice(1);
}

/** Enciende el link público de solo lectura del calendario con su contraseña. Devuelve la contraseña. */
export async function enableCalendarPublicView(
  supabase: Supabase,
  { calendarId, businessName }: { calendarId: string; businessName: string },
): Promise<string> {
  const password = calendarViewPassword(businessName);
  const { error } = await supabase.rpc("admin_set_calendar_view_password", { p_calendar_id: calendarId, p_password: password });
  if (error) throw error;
  return password;
}
