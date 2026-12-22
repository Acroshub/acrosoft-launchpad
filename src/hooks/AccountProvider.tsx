import { useEffect, useState, type ReactNode } from "react";
import { Loader2 } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { readSavedAccountId, saveAccountId, setActiveAccountId } from "@/lib/activeAccount";
import { signOut, useCurrentUser } from "./useAuth";
import { AccountContext, type Account } from "./accountContext";

type Row = {
  account_id: string; name: string; role: Account["role"];
  is_main: boolean; is_subaccount: boolean; suspended: boolean;
  staff: Account["staff"];
};

type State =
  | { status: "loading" }
  | { status: "error" }
  | { status: "ready"; userId: string; accounts: Account[]; account: Account };

/** Resuelve las cuentas del usuario y fija la activa ANTES de que el CRM consulte datos. */
export const AccountProvider = ({ children }: { children: ReactNode }) => {
  const { user } = useCurrentUser();
  const [state, setState] = useState<State>({ status: "loading" });
  const [attempt, setAttempt] = useState(0);
  const userId = user?.id;

  useEffect(() => {
    if (!userId) return;
    let cancelled = false;
    setState({ status: "loading" });

    supabase.rpc("my_accounts").then(({ data, error }) => {
      if (cancelled) return;
      const accounts: Account[] = ((data ?? []) as Row[]).map((r) => ({
        id: r.account_id, name: r.name, role: r.role,
        isMain: r.is_main, isSubaccount: r.is_subaccount, suspended: r.suspended, staff: r.staff,
      }));
      // Sin cuentas (p. ej. staff de negocios suspendidos) se sigue con la propia:
      // la pantalla de "cuenta suspendida" del CRM se encarga.
      if (error) { setState({ status: "error" }); return; }
      const fallback: Account = { id: userId, name: "", role: "owner", isMain: false, isSubaccount: false, suspended: false, staff: null };
      const saved = readSavedAccountId(userId);
      const account = accounts.find((a) => a.id === saved) ?? accounts[0] ?? fallback;
      setActiveAccountId(account.id);
      setState({ status: "ready", userId, account, accounts: accounts.length ? accounts : [account] });
    });

    return () => { cancelled = true; };
  }, [userId, attempt]);

  useEffect(() => () => setActiveAccountId(null), []);

  if (state.status === "error") {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center gap-3 p-4 text-center">
        <p className="text-sm text-muted-foreground">No se pudo cargar tu cuenta.</p>
        <button onClick={() => setAttempt((n) => n + 1)} className="text-sm font-semibold text-primary">Reintentar</button>
        <button onClick={() => signOut()} className="text-xs text-muted-foreground underline">Cerrar sesión</button>
      </div>
    );
  }

  if (state.status === "loading" || state.userId !== userId) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <Loader2 size={24} className="animate-spin text-muted-foreground" />
      </div>
    );
  }

  const switchAccount = (accountId: string, opts?: { view?: string; openAutomationId?: string }) => {
    if (accountId === state.account.id) return;
    saveAccountId(state.userId, accountId);
    localStorage.setItem("crm_view", opts?.view ?? "overview");
    if (opts?.openAutomationId) sessionStorage.setItem("crm_open_automation", opts.openAutomationId);
    // Recarga completa: nada de la cuenta anterior queda en memoria.
    window.location.assign("/crm");
  };

  const patchStaff = (updates: Partial<NonNullable<Account["staff"]>>) => {
    if (!state.account.staff) return;
    const account = { ...state.account, staff: { ...state.account.staff, ...updates } };
    setState({ ...state, account, accounts: state.accounts.map((a) => (a.id === account.id ? account : a)) });
  };

  const patchSuspended = (accountId: string, suspended: boolean) => {
    const patch = (a: Account) => (a.id === accountId ? { ...a, suspended } : a);
    setState((prev) => (prev.status === "ready" ? { ...prev, account: patch(prev.account), accounts: prev.accounts.map(patch) } : prev));
  };

  return (
    <AccountContext.Provider value={{ account: state.account, accounts: state.accounts, switchAccount, patchStaff, patchSuspended }}>
      {children}
    </AccountContext.Provider>
  );
};
