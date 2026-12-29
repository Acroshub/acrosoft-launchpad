// Datos de la sección «Expandlogy»: tablas de trabajos, tarifas por año y link público (solo superadmin en su cuenta principal).
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/lib/supabase";
import type { WorkLine, WorkRate } from "@/lib/workStatement";
import { useAccountId } from "./useAuth";
import { useFinanceAccess } from "./useFinanceAccess";

export interface WorkEntry extends WorkLine { id: string; created_at: string; sheet_id: string }
export type WorkEntryValues = Omit<WorkEntry, "id" | "created_at">;
export interface WorkSheet {
  id: string; created_at: string; name: string;
  /** Con fecha = está en el grupo «Ocultos» (sigue editable) */
  hidden_at: string | null;
}
export interface WorkStatementConfig { public_token: string | null; public_sheet_id: string | null; payment_url: string | null }

const SHEETS = "crm_work_sheets";
const ENTRIES = "crm_work_entries";
const RATES = "crm_work_rates";
const STATEMENTS = "crm_work_statements";
const PAGE = 1000;

export const useWorkSheets = () => {
  const accountId = useAccountId();
  const { expandlogy } = useFinanceAccess();
  return useQuery({
    queryKey: [SHEETS, accountId],
    queryFn: async () => {
      const { data, error } = await supabase.from(SHEETS)
        .select("id, created_at, name, hidden_at")
        .eq("user_id", accountId!).order("created_at", { ascending: false });
      if (error) throw error;
      return (data ?? []) as WorkSheet[];
    },
    enabled: !!accountId && expandlogy,
  });
};

export const useWorkEntries = () => {
  const accountId = useAccountId();
  const { expandlogy } = useFinanceAccess();
  return useQuery({
    queryKey: [ENTRIES, accountId],
    queryFn: async () => {
      // Por páginas: Supabase corta en 1000 filas y un corte silencioso daría un total equivocado.
      const all: WorkEntry[] = [];
      for (let from = 0; ; from += PAGE) {
        const { data, error } = await supabase.from(ENTRIES)
          .select("id, created_at, work_date, job, description, kind, minutes, amount, sheet_id")
          .eq("user_id", accountId!)
          .order("work_date", { ascending: false }).order("created_at", { ascending: false }).order("id")
          .range(from, from + PAGE - 1);
        if (error) throw error;
        all.push(...((data ?? []) as WorkEntry[]));
        if ((data ?? []).length < PAGE) return all;
      }
    },
    enabled: !!accountId && expandlogy,
  });
};

export const useWorkRates = () => {
  const accountId = useAccountId();
  const { expandlogy } = useFinanceAccess();
  return useQuery({
    queryKey: [RATES, accountId],
    queryFn: async () => {
      const { data, error } = await supabase.from(RATES).select("year, normal_rate, overtime_rate")
        .eq("user_id", accountId!).order("year");
      if (error) throw error;
      return (data ?? []) as WorkRate[];
    },
    enabled: !!accountId && expandlogy,
  });
};

export const useWorkStatementConfig = () => {
  const accountId = useAccountId();
  const { expandlogy } = useFinanceAccess();
  return useQuery({
    queryKey: [STATEMENTS, accountId],
    queryFn: async () => {
      const { data, error } = await supabase.from(STATEMENTS).select("public_token, public_sheet_id, payment_url")
        .eq("user_id", accountId!).maybeSingle();
      if (error) throw error;
      return (data ?? { public_token: null, public_sheet_id: null, payment_url: null }) as WorkStatementConfig;
    },
    enabled: !!accountId && expandlogy,
  });
};

export const useWorkLogMutations = () => {
  const qc = useQueryClient();
  const accountId = useAccountId();
  const refresh = (table: string) => () => qc.invalidateQueries({ queryKey: [table, accountId] });

  const saveEntry = useMutation({
    mutationFn: async ({ id, ...values }: WorkEntryValues & { id?: string }) => {
      const { error } = id
        ? await supabase.from(ENTRIES).update(values).eq("id", id)
        : await supabase.from(ENTRIES).insert({ ...values, user_id: accountId });
      if (error) throw error;
    },
    onSettled: refresh(ENTRIES),
  });

  const removeEntry = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from(ENTRIES).delete().eq("id", id);
      if (error) throw error;
    },
    onSettled: refresh(ENTRIES),
  });

  /** Crea o cambia una tabla. El id lo pone quien llama: reintentar una creación no la duplica. */
  const saveSheet = useMutation({
    mutationFn: async ({ isNew, id, ...values }: Partial<Omit<WorkSheet, "created_at">> & { id: string; isNew?: boolean }) => {
      const { error } = isNew
        ? await supabase.from(SHEETS).upsert({ id, ...values, user_id: accountId })
        : await supabase.from(SHEETS).update(values).eq("id", id);
      if (error) throw error;
    },
    onSettled: refresh(SHEETS),
  });

  /** Borra la tabla y, en cascada, sus trabajos. Si era la del link público, el link queda sin tabla. */
  const removeSheet = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from(SHEETS).delete().eq("id", id);
      if (error) throw error;
    },
    onSettled: () => Promise.all([SHEETS, ENTRIES, STATEMENTS].map((t) => refresh(t)())),
  });

  const saveRates = useMutation({
    mutationFn: async (rates: WorkRate[]) => {
      const { error } = await supabase.from(RATES).upsert(rates.map((r) => ({ ...r, user_id: accountId })), { onConflict: "user_id,year" });
      if (error) throw error;
    },
    onSettled: refresh(RATES),
  });

  const saveConfig = useMutation({
    mutationFn: async (patch: Partial<WorkStatementConfig>) => {
      const { error } = await supabase.from(STATEMENTS).upsert({ ...patch, user_id: accountId }, { onConflict: "user_id" });
      if (error) throw error;
    },
    onSettled: refresh(STATEMENTS),
  });

  return { saveSheet, removeSheet, saveEntry, removeEntry, saveRates, saveConfig };
};
