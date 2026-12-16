// Datos de Ad Accounts: Business Managers y sus Ad Accounts (solo superadmin en su cuenta principal).
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/lib/supabase";
import { useAccountId, useIsMainAdmin } from "./useAuth";

export interface BusinessManager { id: string; created_at: string; bm_id: string; name: string; url: string }
export interface BmAdAccount {
  id: string; created_at: string; business_manager_id: string;
  account_id: string; name: string; url: string; in_use: boolean;
}
export interface NewAdAccount { account_id: string; url: string; name?: string }

const BMS = "crm_business_managers";
const ACCOUNTS = "crm_bm_ad_accounts";

/** El ID ya existe (restricción única de Postgres). */
export const isDuplicate = (error: unknown): boolean => (error as { code?: string } | null)?.code === "23505";

export const useBusinessManagers = () => {
  const accountId = useAccountId();
  const isMainAdmin = useIsMainAdmin();
  return useQuery({
    queryKey: [BMS, accountId],
    queryFn: async () => {
      const { data, error } = await supabase.from(BMS).select("id, created_at, bm_id, name, url")
        .eq("user_id", accountId!).order("created_at");
      if (error) throw error;
      return (data ?? []) as BusinessManager[];
    },
    enabled: !!accountId && isMainAdmin,
  });
};

export const useBmAdAccounts = () => {
  const accountId = useAccountId();
  const isMainAdmin = useIsMainAdmin();
  return useQuery({
    queryKey: [ACCOUNTS, accountId],
    queryFn: async () => {
      const { data, error } = await supabase.from(ACCOUNTS)
        .select("id, created_at, business_manager_id, account_id, name, url, in_use")
        .eq("user_id", accountId!).order("created_at");
      if (error) throw error;
      return (data ?? []) as BmAdAccount[];
    },
    enabled: !!accountId && isMainAdmin,
  });
};

export const useBusinessManagerMutations = () => {
  const qc = useQueryClient();
  const accountId = useAccountId();
  const bmKey = [BMS, accountId];
  const accKey = [ACCOUNTS, accountId];
  const refresh = () => Promise.all([qc.invalidateQueries({ queryKey: bmKey }), qc.invalidateQueries({ queryKey: accKey })]);

  /** BM nueva, con las Ad Accounts que se hayan pegado. */
  const addBm = useMutation({
    mutationFn: async ({ bm, accounts }: { bm: Pick<BusinessManager, "bm_id" | "name" | "url">; accounts: NewAdAccount[] }) => {
      const { data, error } = await supabase.from(BMS).insert({ ...bm, user_id: accountId }).select("id").single();
      if (error) throw error;
      if (accounts.length === 0) return;
      const { error: accError } = await supabase.from(ACCOUNTS)
        .insert(accounts.map((a) => ({ name: "", ...a, user_id: accountId, business_manager_id: data.id })));
      if (accError) {
        // Sin las cuentas la BM queda a medias: se deshace para poder reintentar con los mismos datos.
        await supabase.from(BMS).delete().eq("id", data.id);
        throw accError;
      }
    },
    onSettled: refresh,
  });

  const updateBm = useMutation({
    mutationFn: async ({ id, ...patch }: Partial<BusinessManager> & { id: string }) => {
      const { error } = await supabase.from(BMS).update(patch).eq("id", id);
      if (error) throw error;
    },
    onSettled: refresh,
  });

  /** Borra la BM y, en cascada, sus Ad Accounts. */
  const removeBm = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from(BMS).delete().eq("id", id);
      if (error) throw error;
    },
    onSettled: refresh,
  });

  /** Añade Ad Accounts a la BM elegida. */
  const addAccounts = useMutation({
    mutationFn: async ({ bmRowId, accounts }: { bmRowId: string; accounts: NewAdAccount[] }) => {
      const { error } = await supabase.from(ACCOUNTS)
        .insert(accounts.map((a) => ({ name: "", ...a, user_id: accountId, business_manager_id: bmRowId })));
      if (error) throw error;
    },
    onSettled: refresh,
  });

  const updateAccount = useMutation({
    mutationFn: async ({ id, ...patch }: Partial<BmAdAccount> & { id: string }) => {
      // Cambio al instante en pantalla: marcar «en uso» no debe esperar a la base.
      qc.setQueryData<BmAdAccount[]>(accKey, (old = []) => old.map((a) => (a.id === id ? { ...a, ...patch } : a)));
      const { error } = await supabase.from(ACCOUNTS).update(patch).eq("id", id);
      if (error) throw error;
    },
    onSettled: () => qc.invalidateQueries({ queryKey: accKey }),
  });

  const removeAccount = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from(ACCOUNTS).delete().eq("id", id);
      if (error) throw error;
    },
    onSettled: refresh,
  });

  return { addBm, updateBm, removeBm, addAccounts, updateAccount, removeAccount };
};
