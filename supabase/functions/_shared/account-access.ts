/**
 * ¿Puede este usuario actuar sobre esta cuenta? Misma regla que la base de datos:
 * es la suya, es una subcuenta del superadmin, o es staff activo con el permiso.
 */

// deno-lint-ignore no-explicit-any
type Supabase = any;

const SUPER_ADMIN_EMAIL = "e.daniel.acero.r@gmail.com";

export async function isMySubaccount(supabase: Supabase, callerId: string, accountId: string): Promise<boolean> {
  const { data } = await supabase.auth.admin.getUserById(callerId);
  if (data?.user?.email?.toLowerCase() !== SUPER_ADMIN_EMAIL) return false;
  const { data: account } = await supabase
    .from("crm_client_accounts")
    .select("id")
    .eq("admin_user_id", callerId)
    .eq("client_user_id", accountId)
    .is("deleted_at", null)
    .limit(1);
  return !!account?.length;
}

export async function canActOnAccount(
  supabase: Supabase,
  callerId: string,
  accountId: string,
  perm?: { column: string; action: string },
): Promise<boolean> {
  if (callerId === accountId) return true;
  if (await isMySubaccount(supabase, callerId, accountId)) return true;
  const { data: staff } = await supabase
    .from("crm_staff")
    .select("*")
    .eq("staff_user_id", callerId)
    .eq("owner_user_id", accountId)
    .eq("status", "active")
    .maybeSingle();
  if (!staff) return false;
  return perm ? staff[perm.column]?.[perm.action] === true : true;
}
