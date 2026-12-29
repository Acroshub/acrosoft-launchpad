import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { getCorsHeaders } from "../_shared/cors.ts";
import { isMySubaccount } from "../_shared/account-access.ts";
import { getCrmUser, hasExpandlogy } from "../_shared/co-admin.ts";

const supabase = createClient(
  Deno.env.get("SUPABASE_URL")!,
  Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
);

const MIN_PASSWORD = 8;

/**
 * POST /functions/v1/staff-access     (verify_jwt = true)
 *
 * El dueño de la cuenta (o el superadmin, para sus subcuentas) le crea el acceso a un staff con una contraseña
 * que elige él: sin correo de invitación ni activación. El staff entra con su correo o con su teléfono
 * (login-with-phone busca crm_staff.phone). Un staff sin correo se guarda con uno interno que nadie usa.
 *
 * Body: { staff_id: string, password?: string }
 *   - Si la persona todavía no tiene usuario, se crea con esa contraseña (obligatoria).
 *   - Si ya tiene usuario (staff en otra cuenta), se vincula; la contraseña, si viene, se cambia.
 *   - Nunca se cambia la contraseña de un usuario que no sea solo staff (dueño de una cuenta o el superadmin):
 *     ese se vincula tal cual y entra con la suya.
 *
 * Responde 200 { staff_user_id, created?: true, password_changed?: true, kept_password?: true }
 */
Deno.serve(async (req) => {
  const corsHeaders = getCorsHeaders(req);
  const respond = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });
  if (req.method !== "POST") return respond({ error: "Método no permitido" }, 405);

  const authHeader = req.headers.get("Authorization");
  if (!authHeader) return respond({ error: "Unauthorized" }, 401);
  const { data: { user: caller }, error: authErr } = await getCrmUser(supabase, authHeader.replace("Bearer ", ""));
  if (authErr || !caller) return respond({ error: "Unauthorized" }, 401);

  try {
    const body = await req.json().catch(() => ({}));
    const staffId = typeof body?.staff_id === "string" ? body.staff_id : "";
    const password = typeof body?.password === "string" ? body.password : "";
    if (!staffId) return respond({ error: "Falta el staff" }, 400);
    if (password && password.length < MIN_PASSWORD) {
      return respond({ error: `La contraseña debe tener al menos ${MIN_PASSWORD} caracteres` }, 400);
    }

    const { data: staff } = await supabase.from("crm_staff")
      .select("id, name, email, phone, status, staff_user_id, owner_user_id, added_by, added_by_agency")
      .eq("id", staffId).maybeSingle();
    if (!staff) return respond({ error: "Staff no encontrado" }, 404);

    // Misma regla que invite-staff-user: el dueño gestiona su staff (salvo el que puso la agencia);
    // el superadmin, el de sus subcuentas.
    const isOwner = staff.owner_user_id === caller.id;
    const isAgency = !isOwner && await isMySubaccount(supabase, caller.id, staff.owner_user_id);
    if (!isAgency && !(isOwner && (!staff.added_by_agency || staff.added_by === caller.id))) {
      return respond({ error: "Staff no encontrado" }, 404);
    }
    const email = String(staff.email ?? "").trim().toLowerCase();
    if ((caller as { coAdminId?: string }).coAdminId && await hasExpandlogy(supabase, email)) {
      return respond({ error: "Solo Daniel Acero puede cambiar el acceso de esta persona" }, 403);
    }
    if (!email) return respond({ error: "El staff no tiene usuario para entrar" }, 400);

    // ── ¿Ya existe el usuario? ─────────────────────────────────────────────────────────────────
    let userId: string | null = staff.staff_user_id ?? await findUserIdByEmail(email);
    let created = false;
    let passwordChanged = false;
    let keptPassword = false;

    if (!userId) {
      if (!password) return respond({ error: "Pon una contraseña para darle acceso" }, 400);
      const { data, error } = await supabase.auth.admin.createUser({
        email,
        password,
        email_confirm: true,
        user_metadata: {
          full_name: staff.name,
          account_type: "staff",
          staff_id: staff.id,
          owner_user_id: staff.owner_user_id,
        },
      });
      if (error || !data.user) {
        console.error("staff-access createUser:", error);
        return respond({ error: "No se pudo crear el usuario" }, 500);
      }
      userId = data.user.id;
      created = true;
    } else if (password) {
      if (await isStaffOnly(userId)) {
        const { error } = await supabase.auth.admin.updateUserById(userId, { password });
        if (error) {
          console.error("staff-access updateUserById:", error);
          return respond({ error: "No se pudo cambiar la contraseña" }, 500);
        }
        passwordChanged = true;
      } else {
        keptPassword = true;
      }
    }

    // ── Vincular y activar: esta ficha y las de la misma persona que agregó la misma persona ─────
    // Un staff desactivado queda vinculado pero sigue desactivado.
    const { error: linkErr } = await supabase.from("crm_staff")
      .update({ staff_user_id: userId, ...(staff.status === "inactive" ? {} : { status: "active" }) })
      .eq("id", staff.id);
    if (linkErr) {
      console.error("staff-access link:", linkErr);
      return respond({ error: "No se pudo activar el staff" }, 500);
    }
    if (staff.added_by) {
      await supabase.from("crm_staff")
        .update({ staff_user_id: userId, status: "active" })
        .ilike("email", email).is("staff_user_id", null).eq("status", "invited").eq("added_by", staff.added_by);
    }

    return respond({
      staff_user_id: userId,
      ...(created ? { created: true } : {}),
      ...(passwordChanged ? { password_changed: true } : {}),
      ...(keptPassword ? { kept_password: true } : {}),
    });
  } catch (err) {
    console.error("staff-access error:", err);
    return respond({ error: "Error interno" }, 500);
  }
});

async function findUserIdByEmail(email: string): Promise<string | null> {
  for (let page = 1; ; page++) {
    const { data, error } = await supabase.auth.admin.listUsers({ page, perPage: 1000 });
    if (error || !data?.users?.length) return null;
    const hit = data.users.find((u) => u.email?.toLowerCase() === email);
    if (hit) return hit.id;
    if (data.users.length < 1000) return null;
  }
}

/** Usuario que solo es staff: no es dueño de ninguna cuenta ni es el superadmin. */
async function isStaffOnly(userId: string): Promise<boolean> {
  const { data: u } = await supabase.auth.admin.getUserById(userId);
  if (u?.user?.user_metadata?.account_type !== "staff") return false;
  const { data: adminId } = await supabase.rpc("get_admin_user_id");
  if (adminId === userId) return false;
  const { data: owns } = await supabase.from("crm_client_accounts").select("id").eq("client_user_id", userId).limit(1);
  return !owns?.length;
}
