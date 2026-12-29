import { useAccount } from "./accountContext";
import { useIsMainAdmin } from "./useAuth";
import { useIsCoAdmin } from "./useIsCoAdmin";

/**
 * Ventas, Rentabilidad y Expandlogy: el superadmin en su cuenta principal, o el staff de esa cuenta
 * al que se le muestre la sección. La base de datos aplica la misma regla (staff_finance_access).
 */
export const useFinanceAccess = () => {
  const isMainAdmin = useIsMainAdmin();
  const account = useAccount()?.account;
  // Los co-admins ven todo menos Expandlogy
  const isCoAdmin = useIsCoAdmin();
  const staff = account?.isMain ? account.staff : null;
  return {
    ventas:       isMainAdmin || !!staff?.perm_ventas?.read,
    rentabilidad: isMainAdmin || !!staff?.perm_rentabilidad?.read,
    expandlogy:   !isCoAdmin && (isMainAdmin || !!staff?.perm_expandlogy?.read),
  };
};
