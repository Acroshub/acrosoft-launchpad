// Bóveda de tarjetas del superadmin (verify_jwt = true, además se comprueba aquí que sea el superadmin; mismo patrón que staff-access).
//   { action: "reveal", id }  → descifra y devuelve la tarjeta (nombre, número, vencimiento, CVV, ZIP). Anota cuándo y cuántas veces se vio.
//   { action: "done", id }    → la marca «agregada» y BORRA el texto cifrado (queda la fila como recibo: cliente, marca y últimos 4).
// La llave de cifrado (CARD_VAULT_KEY) solo existe en los secretos de las funciones. Las respuestas con datos de la tarjeta no se guardan en caché
// y nunca se registra (console.log) lo descifrado.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { getCorsHeaders } from "../_shared/cors.ts";
import { decryptCard, importVaultKey } from "../_shared/card-vault.ts";
import { isValidUUID } from "../_shared/validate.ts";
import { getCrmUser } from "../_shared/co-admin.ts";

const supabase = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);

Deno.serve(async (req) => {
  const cors = getCorsHeaders(req);
  const respond = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json", "Cache-Control": "no-store" } });
  if (req.method === "OPTIONS") return new Response(null, { headers: cors });
  if (req.method !== "POST") return respond({ error: "Método no permitido" }, 405);

  // Solo el superadmin (su sesión, no la service key ni un tercero con la anon key).
  const token = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "").trim();
  if (!token) return respond({ error: "No autorizado" }, 401);
  const { data: { user }, error: authErr } = await getCrmUser(supabase, token);
  if (authErr || !user) return respond({ error: "No autorizado" }, 401);
  const { data: adminId } = await supabase.rpc("get_admin_user_id");
  if (!adminId || user.id !== adminId) return respond({ error: "No autorizado" }, 403);

  try {
    const body = await req.json().catch(() => ({}));
    const id = body?.id;
    if (!isValidUUID(id)) return respond({ error: "Tarjeta no encontrada" }, 404);

    const { data: row } = await supabase.from("crm_card_submissions")
      .select("id, vault, reveal_count").eq("id", id).eq("user_id", adminId as string).maybeSingle();
    if (!row) return respond({ error: "Tarjeta no encontrada" }, 404);

    if (body?.action === "reveal") {
      if (!row.vault) return respond({ error: "Los datos de esta tarjeta ya se borraron" }, 410);
      const secret = await decryptCard(await importVaultKey(Deno.env.get("CARD_VAULT_KEY")), row.id, row.vault);
      await supabase.from("crm_card_submissions")
        .update({ last_revealed_at: new Date().toISOString(), reveal_count: (row.reveal_count ?? 0) + 1 }).eq("id", row.id);
      return respond({ card: secret });
    }

    if (body?.action === "done") {
      const { error } = await supabase.from("crm_card_submissions")
        .update({ status: "added", vault: null, purged_at: new Date().toISOString() }).eq("id", row.id);
      if (error) return respond({ error: "No se pudo guardar" }, 500);
      return respond({ ok: true });
    }

    return respond({ error: "Acción desconocida" }, 400);
  } catch (e) {
    console.error("card-vault:", e instanceof Error ? e.message : "error");
    return respond({ error: "Error inesperado" }, 500);
  }
});
