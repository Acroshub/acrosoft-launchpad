import { useEffect, useMemo } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/lib/supabase";
import { groupPeople, isEmailKey, type CommMessage, type CommPerson, type CommThreadExtra } from "@/lib/comms";

/**
 * Comunicaciones: historial de SMS, correos y WhatsApp sin chat (crm_comm_messages) y quién es cada persona.
 * Todo es solo del superadmin: la base de datos no le devuelve nada a nadie más.
 */

const PEOPLE_KEY = ["comm_people"];
const EXTRA_KEY = ["comm_threads_extra"];
const OPTOUT_KEY = ["comm_sms_opt_outs"];

/** Fichas por persona (clave → contactos y dueños de subcuenta con ese teléfono o correo). */
export function useCommPeople(enabled: boolean) {
  const query = useQuery({
    queryKey: PEOPLE_KEY,
    enabled,
    staleTime: 60_000,
    queryFn: async () => {
      const { data, error } = await supabase.rpc("comm_people");
      if (error) throw error;
      return (data ?? []) as CommPerson[];
    },
  });
  const byKey = useMemo(() => groupPeople(query.data ?? []), [query.data]);
  return { ...query, byKey };
}

/** Personas con historial pero sin chat de WhatsApp. */
export function useCommThreadsExtra(enabled: boolean) {
  return useQuery({
    queryKey: EXTRA_KEY,
    enabled,
    staleTime: 60_000,
    queryFn: async () => {
      const { data, error } = await supabase.rpc("comm_threads_extra");
      if (error) throw error;
      return ((data ?? []) as CommThreadExtra[]).map((t) => ({ ...t, total: Number(t.total) }));
    },
  });
}

/** Teléfonos (clave) que respondieron STOP a los SMS. */
export function useSmsOptOuts(enabled: boolean) {
  const query = useQuery({
    queryKey: OPTOUT_KEY,
    enabled,
    staleTime: 60_000,
    queryFn: async () => {
      const { data, error } = await supabase.rpc("comm_sms_opt_outs");
      if (error) throw error;
      return (data ?? []) as { key: string; opted_out_at: string }[];
    },
  });
  const byKey = useMemo(() => new Map((query.data ?? []).map((r) => [r.key, r.opted_out_at])), [query.data]);
  return { ...query, byKey };
}

/** Historial de una persona: por teléfono, o por correo si su hilo es solo de correo. */
export function useCommMessages(key: string | null, enabled: boolean) {
  return useQuery({
    queryKey: ["comm_messages", key],
    enabled: enabled && !!key,
    queryFn: async () => {
      let q = supabase.from("crm_comm_messages").select("*");
      q = isEmailKey(key!) ? q.is("phone", null).eq("email", key!.slice("email:".length)) : q.eq("phone", key!);
      const { data, error } = await q.order("created_at", { ascending: true }).limit(500);
      if (error) throw error;
      return (data ?? []) as CommMessage[];
    },
  });
}

/** Lo nuevo entra solo: un SMS recibido o un envío de una automatización aparece sin recargar. */
export function useCommRealtime(enabled: boolean) {
  const qc = useQueryClient();
  useEffect(() => {
    if (!enabled) return;
    const channel = supabase
      .channel("comm-inbox")
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "crm_comm_messages" }, (payload) => {
        const row = payload.new as CommMessage;
        const key = row.phone ?? (row.email ? `email:${row.email.toLowerCase()}` : null);
        if (key) {
          qc.setQueryData<CommMessage[]>(["comm_messages", key], (prev) =>
            prev && !prev.some((m) => m.id === row.id) ? [...prev, row] : prev);
        }
        qc.invalidateQueries({ queryKey: EXTRA_KEY });
        qc.invalidateQueries({ queryKey: PEOPLE_KEY });
        if (row.direction === "in") qc.invalidateQueries({ queryKey: OPTOUT_KEY });
      })
      .subscribe();
    return () => { supabase.removeChannel(channel); };
  }, [enabled, qc]);
}

export interface SendCommEmailInput {
  to: string;
  subject: string;
  body: string;
  account_id?: string | null;
  contact_id?: string | null;
  /** Clave del hilo (teléfono) para que el correo quede junto a sus SMS y WhatsApp. */
  phone?: string | null;
}

/** Llama a una Edge Function de envío y, si falla, deja el motivo que trae el cuerpo del error. */
async function invokeSend(fn: string, body: unknown): Promise<{ id: string | null }> {
  const { data, error } = await supabase.functions.invoke(fn, { body });
  if (error) {
    // El cuerpo del error trae el motivo (correo inválido, número dado de baja, Resend o Twilio caídos…).
    const ctx = (error as { context?: Response }).context;
    const detail = ctx ? await ctx.json().catch(() => null) : null;
    throw new Error(detail?.error ?? error.message);
  }
  return data as { id: string | null };
}

export interface SendCommSmsInput {
  /** Clave del hilo: teléfono con código de país. */
  phone: string;
  body: string;
  account_id?: string | null;
  contact_id?: string | null;
}

export function useSendCommSms() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: SendCommSmsInput) => invokeSend("comm-send-sms", input),
    onSettled: (_d, _e, input) => {
      qc.invalidateQueries({ queryKey: ["comm_messages", input.phone] });
      qc.invalidateQueries({ queryKey: EXTRA_KEY });
      qc.invalidateQueries({ queryKey: PEOPLE_KEY });
      qc.invalidateQueries({ queryKey: OPTOUT_KEY });
    },
  });
}

export function useSendCommEmail() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: SendCommEmailInput) => invokeSend("comm-send-email", input),
    onSettled: (_d, _e, input) => {
      const key = input.phone ?? `email:${input.to.toLowerCase()}`;
      qc.invalidateQueries({ queryKey: ["comm_messages", key] });
      qc.invalidateQueries({ queryKey: EXTRA_KEY });
      qc.invalidateQueries({ queryKey: PEOPLE_KEY });
    },
  });
}
