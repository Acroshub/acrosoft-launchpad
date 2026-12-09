/**
 * Emisión de eventos para las Automatizaciones desde las Edge Functions.
 *
 * Citas, contactos y ventas emiten solos desde la base de datos (triggers en 20261209f_automatizaciones.sql).
 * Aquí van los eventos que solo conoce una función: formularios enviados y avisos de WhatsApp IA.
 *
 * Reglas: nunca lanza (el evento nunca puede romper lo que lo provocó) y despierta al motor al momento
 * para que el aviso no espere al cron del minuto siguiente.
 */
import { buildFormAnswers } from "./appointment-answers.ts";
import type { TriggerType } from "./automation-core.ts";

// deno-lint-ignore no-explicit-any
type Client = any;

export interface AutomationEvent {
  user_id: string;
  type: TriggerType;
  contact_id?: string | null;
  payload?: Record<string, unknown>;
}

/** Despierta al motor sin esperar la respuesta. */
export function kickAutomations(): void {
  const url = Deno.env.get("SUPABASE_URL");
  const key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !key) return;
  fetch(`${url}/functions/v1/run-automations`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${key}` },
    body: "{}",
  }).catch(() => {});
}

export async function emitAutomationEvent(supabase: Client, ev: AutomationEvent): Promise<void> {
  try {
    const { error } = await supabase.rpc("_automation_emit", {
      p_user: ev.user_id, p_type: ev.type, p_contact: ev.contact_id ?? null, p_payload: ev.payload ?? {},
    });
    if (error) throw error;
    kickAutomations();
  } catch (e) {
    console.error(`[automations] no se pudo emitir ${ev.type} (no afecta lo demás):`, e);
  }
}

/**
 * Formulario enviado. Si no se conoce el id del contacto, el motor lo busca por correo o teléfono
 * (las landings guardan el contacto después del envío).
 */
export async function emitFormSubmitted(
  supabase: Client,
  o: {
    form: { id: string; user_id: string; name?: string | null; fields?: unknown };
    data: Record<string, unknown>;
    contactId?: string | null;
    email?: string | null;
    phone?: string | null;
  },
): Promise<void> {
  await emitAutomationEvent(supabase, {
    user_id: o.form.user_id,
    type: "form_submitted",
    contact_id: o.contactId ?? null,
    payload: {
      form_id: o.form.id,
      form_name: o.form.name ?? "",
      answers: buildFormAnswers(o.form.fields, o.data),
      contact_email: o.email ?? null,
      contact_phone: o.phone ?? null,
    },
  });
}

/** Aviso de WhatsApp IA (los textos que antes iban fijos en el push al dueño). */
export async function emitWaNotice(
  supabase: Client,
  o: { user_id: string; type: TriggerType; title: string; body: string; phone?: string | null; contactId?: string | null },
): Promise<void> {
  await emitAutomationEvent(supabase, {
    user_id: o.user_id,
    type: o.type,
    contact_id: o.contactId ?? null,
    payload: { aviso_titulo: o.title, aviso_texto: o.body, contact_phone: o.phone ?? null },
  });
}
