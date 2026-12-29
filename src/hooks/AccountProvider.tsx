import { useEffect, useState, type ReactNode } from "react";
import { Loader2 } from "lucide-react";
import { supabase, type CrmStaff } from "@/lib/supabase";
import { readSavedAccountId, saveAccountId, setActiveAccountId } from "@/lib/activeAccount";
import { clearViewAs, readViewAs, saveViewAs } from "@/lib/viewAsStaff";
import { SUPER_ADMIN_EMAIL, signOut, useCurrentUser } from "./useAuth";
import { AccountContext, type Account } from "./accountContext";

type Row = {
  account_id: string; name: string; role: Account["role"];
  is_main: boolean; is_subaccount: boolean; suspended: boolean;
  staff: Account["staff"];
};

type State =
  | { status: "loading" }
  | { status: "error" }
  | {
      status: "ready"; userId: string; accounts: Account[]; account: Account;
      /** Las cuentas reales; difieren de `accounts` mientras se mira como staff. */
      ownAccounts: Account[];
      viewingAs: { name: string; email: string; coAdmin: boolean } | null;
    };

/** Las cuentas tal como las vería ese staff: una por ficha suya, con sus permisos. */
const staffAccounts = async (email: string, own: Account[]) => {
  const [{ data, error }, coAdmins] = await Promise.all([
    supabase.from("crm_staff").select("*"),
    supabase.rpc("co_admin_emails"),
  ]);
  if (error || coAdmins.error) return { list: [] as Account[], name: "", coAdmin: false };
  const rows = (data as CrmStaff[]).filter((r) => r.email.toLowerCase() === email);
  const coAdmin = ((coAdmins.data ?? []) as string[]).includes(email);
  // Un co-admin ve las mismas cuentas que el superadmin; un staff, solo las de sus fichas y con sus permisos.
  const list = coAdmin ? own : own.flatMap((a) => {
    const staff = rows.find((r) => r.owner_user_id === a.id);
    return staff && !a.suspended ? [{ ...a, role: "staff" as const, staff }] : [];
  });
  return { list, name: rows[0]?.name ?? email, coAdmin };
};

/** Resuelve las cuentas del usuario y fija la activa ANTES de que el CRM consulte datos. */
export const AccountProvider = ({ children }: { children: ReactNode }) => {
  const { user } = useCurrentUser();
  const [state, setState] = useState<State>({ status: "loading" });
  const [attempt, setAttempt] = useState(0);
  const userId = user?.id;
  const isSuperAdmin = user?.email === SUPER_ADMIN_EMAIL;

  useEffect(() => {
    if (!userId) return;
    let cancelled = false;
    setState({ status: "loading" });

    supabase.rpc("my_accounts").then(async ({ data, error }) => {
      if (cancelled) return;
      const accounts: Account[] = ((data ?? []) as Row[]).map((r) => ({
        id: r.account_id, name: r.name, role: r.role,
        isMain: r.is_main, isSubaccount: r.is_subaccount, suspended: r.suspended, staff: r.staff,
      }));
      // Sin cuentas (p. ej. staff de negocios suspendidos) se sigue con la propia:
      // la pantalla de "cuenta suspendida" del CRM se encarga.
      if (error) { setState({ status: "error" }); return; }
      const fallback: Account = { id: userId, name: "", role: "owner", isMain: false, isSubaccount: false, suspended: false, staff: null };
      const viewAs = isSuperAdmin ? readViewAs(userId) : null;
      const preview = viewAs ? await staffAccounts(viewAs.email, accounts) : null;
      const asStaff = preview?.list ?? [];
      if (cancelled) return;
      // La ficha ya no existe (o su cuenta se pausó): se vuelve a la vista propia.
      if (viewAs && !asStaff.length) clearViewAs(userId);

      const list = asStaff.length ? asStaff : accounts;
      const saved = asStaff.length ? viewAs!.accountId : readSavedAccountId(userId);
      const account = list.find((a) => a.id === saved) ?? list[0] ?? fallback;
      setActiveAccountId(account.id);
      setState({
        status: "ready", userId, account,
        accounts: list.length ? list : [account],
        ownAccounts: accounts,
        viewingAs: asStaff.length ? { name: preview!.name, email: viewAs!.email, coAdmin: preview!.coAdmin } : null,
      });
    });

    return () => { cancelled = true; };
  }, [userId, isSuperAdmin, attempt]);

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
    if (state.viewingAs) saveViewAs(state.userId, { email: state.viewingAs.email, accountId });
    else saveAccountId(state.userId, accountId);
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

  const reload = () => {
    localStorage.setItem("crm_view", "overview");
    window.location.assign("/crm");
  };

  const viewAsStaff = (email: string) => {
    saveViewAs(state.userId, { email });
    reload();
  };

  const exitViewAs = () => {
    clearViewAs(state.userId);
    reload();
  };

  return (
    <AccountContext.Provider value={{
      account: state.account, accounts: state.accounts, switchAccount, patchStaff, patchSuspended,
      viewingAs: state.viewingAs,
      viewAsStaff: isSuperAdmin && !state.viewingAs ? viewAsStaff : undefined,
      exitViewAs,
    }}>
      {children}
    </AccountContext.Provider>
  );
};
