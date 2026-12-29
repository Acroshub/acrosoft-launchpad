/**
 * «Login as Staff»: el superadmin ve el CRM con los permisos de un staff, sin cambiar de sesión.
 * Solo cambia lo que se muestra (la base de datos sigue viéndolo como superadmin). Dura lo que dura la pestaña.
 */
export type ViewAsStaff = { email: string; accountId?: string };

const key = (userId: string) => `crm_view_as:${userId}`;

export const readViewAs = (userId: string): ViewAsStaff | null => {
  try {
    const value = JSON.parse(sessionStorage.getItem(key(userId)) ?? "null");
    return typeof value?.email === "string" ? value : null;
  } catch {
    return null;
  }
};

export const saveViewAs = (userId: string, value: ViewAsStaff) =>
  sessionStorage.setItem(key(userId), JSON.stringify(value));

export const clearViewAs = (userId: string) => sessionStorage.removeItem(key(userId));
