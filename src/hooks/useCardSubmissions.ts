// Tarjetas que los clientes dejan en /tarjeta (solo superadmin en su cuenta principal).
// La lista NO trae los datos de la tarjeta (la base ni siquiera deja pedir la columna cifrada): solo marca, últimos 4 y quién la envió.
// Para ver los datos hay que pedírselos a la Edge Function card-vault, que descifra solo para el superadmin.
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/lib/supabase";
import type { CardBrand } from "@/lib/cardForm";
import { useAccountId, useIsMainAdmin } from "./useAuth";

export interface CardSubmission {
  id: string; created_at: string; contact_id: string | null; client_name: string; business: string; contact: string;
  brand: CardBrand; last4: string; status: "pending" | "added";
  purged_at: string | null; last_revealed_at: string | null; reveal_count: number;
}

/** Lo que devuelve card-vault al descifrar. Vive solo en memoria mientras el diálogo está abierto. */
export interface CardSecret { holder: string; number: string; exp_month: number; exp_year: number; cvv: string; zip: string }

const KEY = "crm_card_submissions";
const COLUMNS = "id, created_at, contact_id, client_name, business, contact, brand, last4, status, purged_at, last_revealed_at, reveal_count";

export const useCardSubmissions = () => {
  const accountId = useAccountId();
  const isMainAdmin = useIsMainAdmin();
  return useQuery({
    queryKey: [KEY, accountId],
    queryFn: async () => {
      const { data, error } = await supabase.from("crm_card_submissions").select(COLUMNS)
        .eq("user_id", accountId!).order("created_at", { ascending: false });
      if (error) throw error;
      return (data ?? []) as CardSubmission[];
    },
    enabled: !!accountId && isMainAdmin,
  });
};

async function callVault(action: "reveal" | "done", id: string): Promise<Record<string, unknown>> {
  const { data: { session } } = await supabase.auth.getSession();
  const res = await fetch(`${import.meta.env.VITE_SUPABASE_URL}/functions/v1/card-vault`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${session?.access_token}`,
      apikey: import.meta.env.VITE_SUPABASE_ANON_KEY,
    },
    body: JSON.stringify({ action, id }),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error((json as { error?: string }).error ?? "No se pudo completar");
  return json as Record<string, unknown>;
}

export const useCardMutations = () => {
  const qc = useQueryClient();
  const accountId = useAccountId();
  const refresh = () => qc.invalidateQueries({ queryKey: [KEY, accountId] });

  /** Descifra la tarjeta (queda anotado cuándo y cuántas veces se vio). */
  const reveal = useMutation({
    mutationFn: async (id: string) => (await callVault("reveal", id)).card as CardSecret,
    onSettled: refresh,
  });

  /** «Ya la agregué»: la marca agregada y borra los datos cifrados. */
  const markAdded = useMutation({
    mutationFn: async (id: string) => { await callVault("done", id); },
    onSettled: refresh,
  });

  /** Borra la fila entera. */
  const remove = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from("crm_card_submissions").delete().eq("id", id);
      if (error) throw error;
    },
    onSettled: refresh,
  });

  return { reveal, markAdded, remove };
};
