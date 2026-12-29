import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { getCorsHeaders } from "../_shared/cors.ts";
import { isMySubaccount } from "../_shared/account-access.ts";
import { getCrmUser, hasExpandlogy } from "../_shared/co-admin.ts";

const supabase = createClient(
  Deno.env.get("SUPABASE_URL")!,
  Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
);

/**
 * POST /functions/v1/invite-staff-user
 *
 * Called by the account owner (or the superadmin for a subaccount) to invite a staff member.
 *
 * Auth: caller's JWT (Authorization header)
 * Body: { staff_id: string, resend?: boolean }
 *
 * Una persona puede tener una ficha por cuenta: la primera envía el correo y las demás
 * quedan pendientes; al aceptar se activan todas (activate_staff_invitation).
 *
 * Flow:
 *   1. Verify JWT → get caller
 *   2. Load crm_staff row, verify the caller manages its account
 *   3. inviteUserByEmail → redirects to /crm-setup
 *   4. Update crm_staff.status = 'invited'
 *   5. If email already registered: re-invite if that account never finished
 *      activation, otherwise link the existing auth user directly
 */
Deno.serve(async (req) => {
  const corsHeaders = getCorsHeaders(req);
  const respond = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), {
      status,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });

  const authHeader = req.headers.get("Authorization");
  if (!authHeader) return respond({ error: "Unauthorized" }, 401);

  const { data: { user: caller }, error: authErr } = await getCrmUser(supabase, authHeader.replace("Bearer ", "")
  );
  if (authErr || !caller) return respond({ error: "Unauthorized" }, 401);

  try {
    const { staff_id, resend } = await req.json();
    if (!staff_id) return respond({ error: "staff_id is required" }, 400);

    // ── 1. Load staff and verify ownership ──────────────────────────────────
    const { data: staff, error: staffErr } = await supabase
      .from("crm_staff")
      .select("id, name, email, status, staff_user_id, owner_user_id, added_by, added_by_agency")
      .eq("id", staff_id)
      .single();

    if (staffErr || !staff) return respond({ error: "Staff not found" }, 404);

    // El dueño gestiona su staff (salvo el que puso la agencia); el superadmin, el de sus subcuentas.
    const isOwner = staff.owner_user_id === caller.id;
    const isAgency = !isOwner && await isMySubaccount(supabase, caller.id, staff.owner_user_id);
    if (!isAgency && !(isOwner && (!staff.added_by_agency || staff.added_by === caller.id))) {
      return respond({ error: "Staff not found" }, 404);
    }
    if (!staff.email)       return respond({ error: "Staff has no email address" }, 400);
    if ((caller as { coAdminId?: string }).coAdminId && await hasExpandlogy(supabase, staff.email)) {
      return respond({ error: "Solo Daniel Acero puede cambiar el acceso de esta persona" }, 403);
    }

    const siteUrl = Deno.env.get("SITE_URL") ?? "http://localhost:5173";
    const metadata = {
      full_name:      staff.name,
      account_type:   "staff",
      staff_id:       staff.id,
      owner_user_id:  staff.owner_user_id,
    };

    // ── 2. Send invitation email ─────────────────────────────────────────────
    const { data: inviteData, error: inviteErr } = await supabase.auth.admin.inviteUserByEmail(
      staff.email,
      {
        redirectTo: `${siteUrl}/crm-setup`,
        data: metadata,
      },
    );

    if (inviteErr) {
      const msg = inviteErr.message?.toLowerCase() ?? "";
      if (msg.includes("already registered") || msg.includes("already been registered") || msg.includes("email address is already")) {
        // Find existing user with case-insensitive email match
        const staffEmailLower = staff.email.toLowerCase();
        let existingId: string | undefined;

        // Try paginated search to handle large user bases
        let page = 1;
        outer: while (true) {
          const { data: { users }, error: listErr } = await supabase.auth.admin.listUsers({ page, perPage: 1000 });
          if (listErr || !users?.length) break;
          const found = users.find(u => u.email?.toLowerCase() === staffEmailLower);
          if (found) { existingId = found.id; break outer; }
          if (users.length < 1000) break;
          page++;
        }

        if (existingId) {
          const existingUser = (await supabase.auth.admin.getUserById(existingId)).data.user;
          const isConfirmed = !!existingUser?.email_confirmed_at;
          // Cuenta creada por una invitación de staff que nunca se activó. email_confirmed_at no
          // basta para saberlo: Supabase confirma el email apenas se abre el enlace, antes de
          // que la persona cree su contraseña — y vincularla así la dejaba sin forma de entrar.
          const meta = existingUser?.user_metadata ?? {};
          const { data: pending } = meta.staff_id
            ? await supabase.from("crm_staff")
                .select("id, added_by")
                .eq("id", meta.staff_id).eq("status", "invited").is("staff_user_id", null)
                .maybeSingle()
            : { data: null };
          const isPendingInvitee = !!pending && !staff.staff_user_id;

          // Ya hay un correo en camino del mismo invitador: esta cuenta se activará con él.
          if (isPendingInvitee && !resend && pending.id !== staff.id && pending.added_by === staff.added_by) {
            await supabase.from("crm_staff").update({ status: "invited" }).eq("id", staff_id);
            return respond({ success: true, pending: true });
          }

          // Solo se borra una cuenta que sea de staff: nunca la de un cliente sin confirmar.
          if (meta.account_type === "staff" && (!isConfirmed || isPendingInvitee)) {
            // Never set a password — delete stale auth record and re-invite
            const { error: delErr } = await supabase.auth.admin.deleteUser(existingId);
            if (delErr) {
              console.error("invite-staff-user: no se pudo borrar el usuario pendiente:", delErr);
              return respond({ error: "Error al enviar invitación" }, 500);
            }
            const { data: newInvite, error: newErr } = await supabase.auth.admin.inviteUserByEmail(
              staff.email,
              {
                redirectTo: `${siteUrl}/crm-setup`,
                data: metadata,
              },
            );
            if (newErr) return respond({ error: "Error al enviar invitación" }, 500);
            await supabase.from("crm_staff").update({ status: "invited" }).eq("id", staff_id);
            return respond({ success: true, user_id: newInvite.user.id });
          }

          // Already has a confirmed account — link directly
          await supabase
            .from("crm_staff")
            .update({ staff_user_id: existingId, status: "active" })
            .eq("id", staff_id);
          return respond({ linked: true, staff_user_id: existingId });
        }
      }
      return respond({ error: "Error al enviar invitación" }, 500);
    }

    // ── 3. Mark staff as invited ─────────────────────────────────────────────
    await supabase
      .from("crm_staff")
      .update({ status: "invited" })
      .eq("id", staff_id);

    return respond({ success: true, user_id: inviteData.user.id });

  } catch (err) {
    console.error("invite-staff-user error:", err);
    return respond({ error: "Error interno" }, 500);
  }
});
