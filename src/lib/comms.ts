/**
 * Comunicaciones (antes WhatsApp IA): lógica pura del hilo por persona.
 *
 * Una persona se reconoce por su teléfono (solo dígitos con código de país, igual que comm_phone_key en SQL).
 * El correo solo forma hilo propio cuando no hay teléfono: su clave es «email:<correo>».
 */
import type { CrmWaMessage } from "@/lib/supabase";
import { formatWaIdentifier } from "@/lib/wa-recipient";

export type CommChannel = "sms" | "email" | "whatsapp" | "push";

export interface CommMessage {
  id: string;
  created_at: string;
  channel: CommChannel;
  direction: "out" | "in";
  account_id: string | null;
  contact_id: string | null;
  phone: string | null;
  email: string | null;
  subject: string | null;
  body: string;
  status: "sent" | "failed" | "received";
  error: string | null;
  source: "automation" | "manual" | "inbound" | "system";
  automation_id: string | null;
}

/** Ficha de la persona en una cuenta: contacto de la cuenta, o dueño de la subcuenta. */
export interface CommPerson {
  key: string;
  kind: "contact" | "owner";
  account_id: string;
  account_name: string;
  is_main: boolean;
  contact_id: string | null;
  name: string | null;
  email: string | null;
  phone: string | null;
}

/** Persona con SMS / correos / WhatsApp sin chat de WhatsApp. */
export interface CommThreadExtra {
  key: string;
  phone: string | null;
  email: string | null;
  last_at: string;
  last_channel: CommChannel;
  last_direction: "out" | "in";
  last_subject: string | null;
  last_body: string;
  total: number;
}

export const COMM_THREAD_PREFIX = "comm:";

/**
 * Número de SMS de Acros Software LLC (toll-free de Twilio): por él salen los SMS y a él llegan las respuestas.
 * Es el mismo que usan por defecto las Edge Functions (TWILIO_FROM_NUMBER en run-automations y comm-send-sms).
 */
export const SMS_NUMBER = "+18334826013";
export const SMS_NUMBER_LABEL = "+1 (833) 482-6013";

/**
 * Solo dígitos con código de país; 10 dígitos = EE. UU./Canadá sin el 1. Null si no parece un teléfono
 * (con letras = BSUID de WhatsApp, p. ej. «PE.8902…»: no es un número).
 */
export function commPhoneKey(raw: string | null | undefined): string | null {
  if (/[A-Za-z]/.test(raw ?? "")) return null;
  const d = (raw ?? "").replace(/\D/g, "");
  if (d.length === 10) return `1${d}`;
  return d.length >= 7 && d.length <= 15 ? d : null;
}

export const isEmailKey = (key: string) => key.startsWith("email:");

/**
 * ¿Por qué no se le puede escribir un SMS a este hilo? Null si se puede. El toll-free solo entrega a números +1
 * (clave de 11 dígitos que empieza en 1) y a quien respondió STOP no se le envía.
 */
export function smsBlockReason(key: string | null | undefined, optedOutAt?: string | null): string | null {
  if (!key || isEmailKey(key)) return "Esta persona no tiene teléfono";
  if (!/^1\d{10}$/.test(key)) return "El número toll-free solo entrega a EE. UU. y Canadá (+1)";
  if (optedOutAt) return "Respondió STOP: ya no recibe SMS";
  return null;
}

/** Una fila por cuenta: si la persona es contacto y además dueña, se ve como dueña. */
export function accountBadges(people: CommPerson[]): { account_id: string; label: string; owner: boolean; is_main: boolean }[] {
  const byAccount = new Map<string, { account_id: string; label: string; owner: boolean; is_main: boolean }>();
  for (const p of people) {
    const prev = byAccount.get(p.account_id);
    const owner = p.kind === "owner" || !!prev?.owner;
    byAccount.set(p.account_id, {
      account_id: p.account_id,
      owner,
      is_main: p.is_main,
      label: owner ? `Dueño · ${p.account_name}` : p.account_name,
    });
  }
  // Primero los dueños, después la principal, después las subcuentas por nombre.
  return [...byAccount.values()].sort((a, b) =>
    Number(b.owner) - Number(a.owner) || Number(b.is_main) - Number(a.is_main) || a.label.localeCompare(b.label));
}

/** Nombre a mostrar: el de la ficha de contacto (o del dueño) más reciente que lo tenga. */
export function personName(people: CommPerson[]): string | null {
  return people.find((p) => p.kind === "owner" && p.name)?.name ?? people.find((p) => p.name)?.name ?? null;
}

/** Título de un hilo sin chat: nombre de la ficha, si no el teléfono o el correo. */
export function commThreadTitle(thread: Pick<CommThreadExtra, "key" | "email">, people: CommPerson[]): string {
  return personName(people) ?? (isEmailKey(thread.key) ? thread.email ?? thread.key.slice("email:".length) : formatWaIdentifier(thread.key));
}

/** Correo de la persona para escribirle: el de alguna de sus fichas. */
export function personEmail(people: CommPerson[], fallback?: string | null): string | null {
  return people.find((p) => p.email)?.email?.toLowerCase() ?? fallback ?? null;
}

export function groupPeople(rows: CommPerson[]): Map<string, CommPerson[]> {
  const map = new Map<string, CommPerson[]>();
  for (const r of rows) {
    if (!r.key) continue;
    const list = map.get(r.key);
    if (list) list.push(r); else map.set(r.key, [r]);
  }
  return map;
}

export type TimelineItem =
  | { kind: "wa"; at: string; msg: CrmWaMessage }
  | { kind: "comm"; at: string; msg: CommMessage };

/** Hilo de la persona: WhatsApp del chat + SMS/correos/WhatsApp de automatizaciones, por fecha. Estable en empates. */
export function mergeTimeline(wa: CrmWaMessage[], comm: CommMessage[]): TimelineItem[] {
  const items: TimelineItem[] = [
    ...wa.map((msg) => ({ kind: "wa" as const, at: msg.created_at, msg })),
    ...comm.map((msg) => ({ kind: "comm" as const, at: msg.created_at, msg })),
  ];
  return items
    .map((it, i) => ({ it, i, t: new Date(it.at).getTime() }))
    .sort((a, b) => a.t - b.t || a.i - b.i)
    .map((x) => x.it);
}

export const CHANNEL_LABEL: Record<CommChannel, string> = { sms: "SMS", email: "Correo", whatsapp: "WhatsApp", push: "Push" };

/** Texto corto para la lista de conversaciones. */
export function commPreview(t: Pick<CommThreadExtra, "last_channel" | "last_direction" | "last_subject" | "last_body">): string {
  const text = (t.last_channel === "email" || t.last_channel === "push") && t.last_subject ? t.last_subject : t.last_body.replace(/\s+/g, " ").trim();
  return `${CHANNEL_LABEL[t.last_channel]}${t.last_direction === "in" ? " recibido" : ""}: ${text}`;
}
