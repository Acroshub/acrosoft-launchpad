import { useAccount } from "./accountContext";
import { useCurrentUser } from "./useAuth";

/** Se está viendo como co-superadmin: porque lo es, o porque se mira con «Login as Staff». */
export const useIsCoAdmin = () => {
  const { user } = useCurrentUser();
  const viewing = useAccount()?.viewingAs;
  return !!(user?.coAdmin || viewing?.coAdmin);
};
