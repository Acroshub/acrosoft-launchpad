/**
 * Co-superadmin: entra con su usuario, pero la base de datos la trata como al superadmin (api_pre_request).
 * La app hace lo mismo: `user` pasa a ser el superadmin y `user.coAdmin` guarda quién es de verdad.
 */
import type { User } from "@supabase/supabase-js";
import { supabase } from "@/lib/supabase";

export type CrmUser = User & { coAdmin?: { id: string; email?: string } };

/** Por usuario real. `null` = no es co-admin. */
const known = new Map<string, CrmUser | null>();
const pending = new Map<string, Promise<CrmUser | null>>();

/** Lo ya averiguado, sin esperar: undefined = todavía no se sabe. */
export const knownCrmUser = (user: User): CrmUser | undefined => {
  const alias = known.get(user.id);
  return alias === undefined ? undefined : alias ?? user;
};

export const resolveCrmUser = async (user: User): Promise<CrmUser> => {
  let request = pending.get(user.id);
  if (!request) {
    request = (async () => {
      const { data, error } = await supabase.rpc("co_admin_session");
      if (error) throw error;
      const admin = data as { id: string; email: string } | null;
      return admin
        ? {
            ...user, id: admin.id, email: admin.email,
            user_metadata: { ...user.user_metadata, account_type: undefined },
            coAdmin: { id: user.id, email: user.email },
          }
        : null;
    })();
    pending.set(user.id, request);
  }
  try {
    const alias = await request;
    known.set(user.id, alias);
    return alias ?? user;
  } catch {
    // Sin respuesta se sigue como uno mismo y se vuelve a preguntar la próxima vez.
    pending.delete(user.id);
    return user;
  }
};
