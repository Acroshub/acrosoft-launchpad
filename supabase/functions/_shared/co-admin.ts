/**
 * Co-superadmins (crm_co_admins): la base de datos los trata como al superadmin (api_pre_request) y las Edge
 * Functions deben hacer lo mismo. Misma forma que supabase.auth.getUser, con el superadmin en `user`
 * y `coAdminId` = quien realmente llama. `supabase` debe usar la service key.
 */
// deno-lint-ignore no-explicit-any
export async function getCrmUser(supabase: any, token: string): Promise<{ data: { user: any }; error: any }> {
  const res = await supabase.auth.getUser(token);
  const user = res.data?.user;
  if (res.error || !user) return res;
  const { data: row } = await supabase.from("crm_co_admins").select("user_id").eq("user_id", user.id).maybeSingle();
  if (!row) return res;
  const { data: adminId } = await supabase.rpc("get_admin_user_id");
  const { data: admin } = await supabase.auth.admin.getUserById(adminId);
  if (!admin?.user) return res;
  return { data: { user: { ...admin.user, coAdminId: user.id } }, error: null };
}

/** Un co-admin no puede tocar el acceso de una persona que ve Expandlogy. */
// deno-lint-ignore no-explicit-any
export async function hasExpandlogy(supabase: any, email: string): Promise<boolean> {
  const { data } = await supabase.from("crm_staff").select("email, perm_expandlogy");
  const wanted = email.trim().toLowerCase();
  // deno-lint-ignore no-explicit-any
  return (data ?? []).some((r: any) => r.email?.trim().toLowerCase() === wanted && r.perm_expandlogy?.read);
}
