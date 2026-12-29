import { createContext, useContext } from "react";
import type { CrmStaff } from "@/lib/supabase";

export type Account = {
  id: string;
  name: string;
  /** owner: la propia · agency_admin: el superadmin en una subcuenta · staff: invitado */
  role: "owner" | "agency_admin" | "staff";
  /** Es la cuenta principal (la del superadmin) */
  isMain: boolean;
  isSubaccount: boolean;
  suspended: boolean;
  /** Ficha con los permisos en esta cuenta; null si no se entra como staff */
  staff: CrmStaff | null;
};

export type AccountContextValue = {
  account: Account;
  accounts: Account[];
  /** Cambia de cuenta (recarga completa). `view` abre esa sección y `openAutomationId` esa automatización. */
  switchAccount: (accountId: string, opts?: { view?: string; openAutomationId?: string }) => void;
  /** Refleja en pantalla un cambio de la propia ficha de staff sin recargar. */
  patchStaff: (updates: Partial<CrmStaff>) => void;
  /** Refleja en el selector que una subcuenta se pausó o reactivó, sin recargar. */
  patchSuspended: (accountId: string, suspended: boolean) => void;
  /** «Login as Staff»: nombre de la persona cuya vista se está mirando; null o ausente = la propia. */
  viewingAs?: { name: string; coAdmin?: boolean } | null;
  /** Solo el superadmin. */
  viewAsStaff?: (email: string) => void;
  exitViewAs?: () => void;
};

export const AccountContext = createContext<AccountContextValue | null>(null);

/** null fuera del CRM (páginas públicas y pruebas de componentes sueltos). */
export const useAccount = () => useContext(AccountContext);
