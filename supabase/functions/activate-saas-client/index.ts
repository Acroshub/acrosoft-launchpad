import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { getCorsHeaders } from "../_shared/cors.ts";
import {
  createBookingCalendar, createPhoneAccount, enableCalendarPublicView, SaasAccountError, safeTimezone, seedBusiness,
  type SeededBusiness,
} from "../_shared/saas-account.ts";
import { createSaasAutomations } from "../_shared/saas-automations.ts";
import { getCrmUser } from "../_shared/co-admin.ts";

const SUPER_ADMIN_EMAIL = "e.daniel.acero.r@gmail.com";

const supabase = createClient(
  Deno.env.get("SUPABASE_URL")!,
  Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
);

/**
 * POST /functions/v1/activate-saas-client
 *
 * Body:
 *   contact_id  string   — ID del contacto en crm_contacts
 *   notes       string?  — Notas internas
 *   login_method "email" | "phone"?  — Solo al crear la cuenta (default "email").
 *                  "email": invitación por correo para crear la contraseña.
 *                  "phone": cuenta con su número, sin invitación (ver _shared/saas-account.ts).
 *   calendar    { timezone: string }?  — Solo al crear la cuenta: deja el calendario de reservas listo.
 *
 * Solo el superadmin puede llamar esta función.
 *
 * Solo habilita por primera vez: con un acceso ya creado (activo o pausado) responde 409. Una cuenta pausada se reactiva
 * únicamente con «Reactivar acceso» en la ficha (RPC set_saas_paused).
 *
 * Flujo:
 *   1. Verificar que caller es superadmin
 *   2. Cargar contacto
 *   3. Buscar/crear usuario auth:
 *      a. Si ya hay crm_client_accounts → reutilizar client_user_id (no pide email ni número)
 *      b. Si no, con "phone" → crear la cuenta con email interno y el número en el perfil
 *      c. Si no, con "email" → intentar invite. Si el email ya existe en auth → buscar por RPC
 *   4. Crear crm_client_accounts si no existe
 *   5. Crear crm_saas_access
 *   6. Perfil y servicios desde «Onboarding Acros» si es usuario completamente nuevo (con "phone" ya se hizo en 3b)
 *   7. Calendario de reservas con ese horario, si se pidió (un fallo aquí no deshace la cuenta): 7 días a futuro, SMS
 *      encendidos, link público de solo lectura con contraseña y las 3 automatizaciones de citas (saas-automations.ts)
 */
Deno.serve(async (req) => {
  const corsHeaders = getCorsHeaders(req);
  const respond = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), {
      status,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });

  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });

  try {
    // ── 1. Verificar superadmin ──────────────────────────────────────────────
    const authHeader = req.headers.get("Authorization");
    if (!authHeader) return respond({ error: "No autorizado" }, 401);

    const token = authHeader.replace("Bearer ", "");
    const { data: { user: caller }, error: authErr } = await getCrmUser(supabase, token);
    if (authErr || !caller || caller.email !== SUPER_ADMIN_EMAIL) {
      return respond({ error: "Solo el superadmin puede activar acceso SaaS" }, 403);
    }

    const { contact_id, notes, login_method, calendar } = await req.json();
    if (!contact_id) return respond({ error: "contact_id es requerido" }, 400);

    // ── 2. Cargar contacto ───────────────────────────────────────────────────
    const { data: contact, error: contactErr } = await supabase
      .from("crm_contacts")
      .select("id, user_id, name, email, phone, custom_fields")
      .eq("id", contact_id)
      .single();

    if (contactErr || !contact) return respond({ error: "Contacto no encontrado" }, 404);

    // ── 3. Obtener o crear usuario auth ──────────────────────────────────────
    let clientUserId: string;
    let isNewUser = false;
    let accountEmail: string = contact.email;
    let phoneAccount: Awaited<ReturnType<typeof createPhoneAccount>> | undefined;
    let seeded: SeededBusiness | undefined; // negocio y horario de la cuenta recién creada
    const calendarTimezone = calendar ? safeTimezone(calendar.timezone) : undefined;

    // 3a. Buscar cuenta existente via crm_client_accounts
    const { data: existingAccount } = await supabase
      .from("crm_client_accounts")
      .select("id, status, client_user_id")
      .eq("contact_id", contact_id)
      .maybeSingle();

    const { data: existingAccess, error: existingAccessErr } = await supabase
      .from("crm_saas_access")
      .select("id")
      .eq("contact_id", contact_id)
      .maybeSingle();
    if (existingAccessErr) throw existingAccessErr;
    if (existingAccess || existingAccount?.status === "disabled") {
      return respond({ error: "Este contacto ya tiene acceso SaaS. Si está pausado, usa «Reactivar acceso» en su ficha." }, 409);
    }

    if (existingAccount?.client_user_id) {
      // Cuenta ya existe — reutilizar
      clientUserId = existingAccount.client_user_id;
    } else if (login_method === "phone") {
      // 3b. Solo con número: sin correo al cliente
      phoneAccount = await createPhoneAccount(supabase, { contact, adminUserId: caller.id, timezone: calendarTimezone });
      clientUserId = phoneAccount.userId;
      accountEmail = phoneAccount.email;
      isNewUser = true;
      seeded = phoneAccount;
    } else {
      // 3c. Intentar crear usuario via invite
      if (!contact.email) return respond({ error: "El contacto no tiene email" }, 400);
      const { data: inviteData, error: inviteErr } = await supabase.auth.admin.inviteUserByEmail(
        contact.email,
        {
          redirectTo: `${Deno.env.get("SITE_URL") ?? "http://localhost:5173"}/crm-setup`,
          data: {
            full_name: contact.name,
            account_type: "saas_client",
            admin_user_id: caller.id,
          },
        },
      );

      if (inviteErr) {
        // El email ya existe en auth.users — buscar su ID via RPC
        const isAlreadyRegistered =
          inviteErr.message?.toLowerCase().includes("already registered") ||
          inviteErr.message?.toLowerCase().includes("already been registered") ||
          (inviteErr as any).status === 422;

        if (!isAlreadyRegistered) throw inviteErr;

        const { data: existingUserId, error: rpcErr } = await supabase.rpc(
          "get_user_id_by_email",
          { lookup_email: contact.email },
        );

        if (rpcErr || !existingUserId) {
          return respond({
            error: `El email ${contact.email} ya tiene una cuenta pero no se pudo recuperar. Contacta soporte.`,
          }, 409);
        }

        clientUserId = existingUserId as string;
        // No es usuario nuevo — ya existía, solo vinculamos
      } else {
        clientUserId = inviteData.user.id;
        isNewUser = true;
      }
    }

    // ── 4. Crear crm_client_accounts ────────────────────────────────────────
    // Antes que el acceso: si esto falla, la ficha sigue ofreciendo «Habilitar SaaS» y se puede reintentar.
    if (!existingAccount) {
      const { error: insertErr } = await supabase.from("crm_client_accounts").insert({
        admin_user_id: caller.id,
        contact_id,
        client_user_id: clientUserId,
        client_email: accountEmail,
        status: "active",
      });
      // Ignorar conflictos si la cuenta ya existe por alguna race condition
      if (insertErr && !insertErr.message?.includes("duplicate")) throw insertErr;
    }

    // ── 5. Crear crm_saas_access ─────────────────────────────────────────────
    const { error: accessErr } = await supabase
      .from("crm_saas_access")
      .insert({
        contact_id,
        activated_by: caller.id,
        status: "active",
        starts_at: new Date().toISOString().split("T")[0],
        notes: notes ?? null,
      });
    if (accessErr) throw accessErr;

    // ── 6. Perfil y servicios para usuario completamente nuevo ───────────────
    if (isNewUser && !phoneAccount) {
      try {
        seeded = await seedBusiness(supabase, {
          userId: clientUserId,
          contact,
          fields: { contact_email: contact.email, timezone: calendarTimezone },
        });
      } catch (e) {
        console.error("Business profile seed (non-fatal):", e);
      }
    }

    // ── 7. Calendario de reservas ────────────────────────────────────────────
    // Solo en cuentas recién creadas: a un usuario que ya existía no se le agrega nada.
    let calendarReady: boolean | undefined;
    let calendarSlug: string | null | undefined;
    let calendarPassword: string | undefined;
    let automationsCreated: number | undefined;
    if (calendarTimezone && !existingAccount) {
      calendarReady = false;
      if (seeded) {
        try {
          const created = await createBookingCalendar(supabase, {
            userId: clientUserId,
            businessName: seeded.businessName,
            schedule: seeded.schedule,
            timezone: calendarTimezone,
          });
          calendarReady = true;
          calendarSlug = created.slug ?? created.id;
          try {
            calendarPassword = await enableCalendarPublicView(supabase, { calendarId: created.id, businessName: seeded.businessName });
          } catch (e) {
            console.error("Calendar public view (non-fatal):", e);
          }
        } catch (e) {
          console.error("Booking calendar (non-fatal):", e);
        }
        // Las automatizaciones son de citas: van con el calendario.
        try {
          automationsCreated = await createSaasAutomations(supabase, {
            userId: clientUserId, adminUserId: caller.id, businessName: seeded.businessName, services: seeded.services,
          });
        } catch (e) {
          automationsCreated = 0;
          console.error("SaaS automations (non-fatal):", e);
        }
      }
    }

    return respond({
      success: true,
      client_user_id: clientUserId,
      is_new_user: isNewUser,
      phone_login_ready: phoneAccount?.phoneLoginReady,
      calendar_ready: calendarReady,
      calendar_slug: calendarSlug,
      calendar_password: calendarPassword,
      automations_created: automationsCreated,
    });
  } catch (err) {
    if (err instanceof SaasAccountError) return respond({ error: err.message }, err.status);
    console.error("activate-saas-client error:", err);
    return respond({ error: "Error interno del servidor" }, 500);
  }
});
