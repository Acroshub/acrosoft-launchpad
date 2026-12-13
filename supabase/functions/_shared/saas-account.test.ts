import { assert, assertEquals, assertRejects } from "https://deno.land/std@0.224.0/assert/mod.ts";
import {
  calendarViewPassword, createBookingCalendar, enableCalendarPublicView, createPhoneAccount, findOnboardingFields, onboardingSeed, phoneAccountEmail, phoneDigits, SaasAccountError, safeTimezone,
  seedBusiness,
} from "./saas-account.ts";

const FORM = "2b6d1dae-110e-4e23-9442-540210d4d03d";
const contact = {
  name: "Ramírez Tree Service",
  phone: "+1 713 555 0101",
  custom_fields: { [FORM]: { "ob-name": " Ramírez Trees LLC ", "ob-services": [{ name: "Poda" }, { name: " " }, { name: "Remoción" }] } },
};
const EMAIL = "ramirez-tree-service.17135550101@acrosoftlabs.com";

type Row = Record<string, unknown>;

/** Cliente falso: registra lo que se escribe y responde como la base. */
function fakeSupabase(opts: { logins?: (string | null)[]; existingUserId?: string; linked?: Row[]; profile?: Row | null } = {}) {
  const writes: { table: string; op: string; value: unknown }[] = [];
  const users: Row[] = [];
  const logins = [...(opts.logins ?? [null, EMAIL])];
  const client = {
    rpc: (fn: string) =>
      Promise.resolve({ data: fn === "login_email_for_phone" ? logins.shift() : opts.existingUserId ?? null, error: null }),
    auth: {
      admin: {
        createUser: (u: Row) => {
          users.push(u);
          return Promise.resolve(
            opts.existingUserId
              ? { data: { user: null }, error: { code: "email_exists", message: "already been registered" } }
              : { data: { user: { id: "new-user" } }, error: null },
          );
        },
      },
    },
    from: (table: string) => {
      const result = table === "crm_client_accounts"
        ? { data: opts.linked ?? [], error: null }
        : { data: opts.profile ?? null, error: null };
      // deno-lint-ignore no-explicit-any
      const query: any = {
        select: () => query,
        eq: () => query,
        limit: () => query,
        maybeSingle: () => query,
        insert: (value: unknown) => (writes.push({ table, op: "insert", value }), Promise.resolve({ error: null })),
        update: (value: unknown) => (writes.push({ table, op: "update", value }), { eq: () => Promise.resolve({ error: null }) }),
        then: (resolve: (v: unknown) => unknown) => resolve(result),
      };
      return query;
    },
  };
  return { client, writes, users };
}

Deno.test("phoneDigits acepta números reales y rechaza vacíos, cortos y BSUID", () => {
  assertEquals(phoneDigits("+1 (781) 555-0100"), "17815550100");
  assertEquals(phoneDigits(null), null);
  assertEquals(phoneDigits("12345"), null);
  assertEquals(phoneDigits("PE.890226963914597"), null);
});

Deno.test("el email interno sale del nombre y el número", () => {
  assertEquals(phoneAccountEmail(contact.name, "17135550101"), EMAIL);
  assertEquals(phoneAccountEmail("🌳", "7135550101"), "cliente.7135550101@acrosoftlabs.com");
});

Deno.test("onboardingSeed tolera contactos sin formulario", () => {
  assertEquals(onboardingSeed(null), { businessName: null, schedule: null, services: [], profile: {} });
});

Deno.test("crea la cuenta sin invitación, con el número en el perfil y sin crear servicios", async () => {
  const { client, writes, users } = fakeSupabase();
  const result = await createPhoneAccount(client, { contact, adminUserId: "admin" });

  assertEquals(result, {
    userId: "new-user", email: EMAIL, phoneLoginReady: true, businessName: "Ramírez Trees LLC", schedule: null,
    services: ["Poda", "Remoción"],
  });
  assertEquals(users[0].email_confirm, true);
  assert(String(users[0].password).length >= 32);
  const profile = writes.find((w) => w.table === "crm_business_profile")!.value as Row;
  assertEquals(profile.contact_phone, "+1 713 555 0101");
  assertEquals(profile.business_name, "Ramírez Trees LLC");
  assertEquals(profile.contact_email, undefined);
  assertEquals(writes.some((w) => w.table === "crm_services"), false);
});

Deno.test("no crea nada si el número ya abre otra cuenta", async () => {
  const { client, writes, users } = fakeSupabase({ logins: ["otro@negocio.com"] });
  const error = await assertRejects(() => createPhoneAccount(client, { contact, adminUserId: "admin" }), SaasAccountError);
  assertEquals(error.status, 409);
  assertEquals([users.length, writes.length], [0, 0]);
});

Deno.test("retoma un intento anterior que quedó sin cuenta de cliente", async () => {
  const { client, writes } = fakeSupabase({ existingUserId: "orphan", profile: { id: "p1", contact_phone: null } });
  const result = await createPhoneAccount(client, { contact, adminUserId: "admin" });
  assertEquals(result.userId, "orphan");
  assertEquals(writes.find((w) => w.table === "crm_business_profile")!.op, "update");
});

Deno.test("no reutiliza un usuario que ya es de otro contacto", async () => {
  const { client, writes } = fakeSupabase({ existingUserId: "taken", linked: [{ id: "acc" }] });
  await assertRejects(() => createPhoneAccount(client, { contact, adminUserId: "admin" }), SaasAccountError);
  assertEquals(writes.length, 0);
});

Deno.test("avisa si el número está repetido y no sirve para entrar", async () => {
  const { client } = fakeSupabase({ logins: [null, null] });
  assertEquals((await createPhoneAccount(client, { contact, adminUserId: "admin" })).phoneLoginReady, false);
});

const SCHEDULE = { Lun: { open: true, slots: [{ from: "6:30 AM", to: "8:30 PM" }] } };

/** Cliente falso para el calendario: `rows` es lo que ya existe; `taken` son slugs ocupados. */
function fakeCalendarDb(rows: { calendars?: Row[]; forms?: Row[]; contacts?: Row[] } = {}, taken: string[] = []) {
  const inserts: { table: string; value: Row }[] = [];
  const client = {
    from: (table: string) => {
      const data = table === "crm_calendar_config" ? rows.calendars : table === "crm_forms" ? rows.forms : rows.contacts;
      // deno-lint-ignore no-explicit-any
      const query: any = {
        select: () => query,
        eq: () => query,
        limit: () => query,
        contains: () => query,
        order: () => query,
        insert: (value: Row) => {
          const clash = table === "crm_calendar_config" && taken.includes(value.slug as string);
          if (!clash) inserts.push({ table, value });
          const result = clash
            ? { data: null, error: { code: "23505" } }
            : { data: { id: `${table}-id`, slug: value.slug ?? null }, error: null };
          return { select: () => ({ single: () => Promise.resolve(result) }) };
        },
        then: (resolve: (v: unknown) => unknown) => resolve({ data: data ?? [], error: null }),
      };
      return query;
    },
  };
  return { client, inserts };
}

const calendarInput = { userId: "u1", businessName: "Ramírez Trees LLC", schedule: SCHEDULE, timezone: "America/Chicago" };

Deno.test("el horario del onboarding solo se usa si tiene forma de disponibilidad", () => {
  assertEquals(onboardingSeed({ [FORM]: { "ob-schedule": SCHEDULE } }).schedule, SCHEDULE);
  assertEquals(onboardingSeed({ [FORM]: { "ob-schedule": "lunes a viernes" } }).schedule, null);
});

Deno.test("safeTimezone cae a Nueva York si la zona no existe", () => {
  assertEquals(safeTimezone("America/Chicago"), "America/Chicago");
  assertEquals(safeTimezone("Marte/Base"), "America/New_York");
  assertEquals(safeTimezone(undefined), "America/New_York");
});

Deno.test("toma el onboarding de otra ficha con el mismo teléfono", async () => {
  const filled = { [FORM]: { "ob-name": "Ramírez Trees LLC" } };
  const { client } = fakeCalendarDb({
    contacts: [{ phone: "(999) 000-0000", custom_fields: {} }, { phone: "(713) 555-0101", custom_fields: filled }],
  });
  assertEquals(await findOnboardingFields(client, { name: "Carlos", phone: "+1 713 555 0101", user_id: "admin" }), filled);
});

Deno.test("crea el formulario en inglés y el calendario vinculado con SMS", async () => {
  const { client, inserts } = fakeCalendarDb();
  const result = await createBookingCalendar(client, calendarInput);

  assertEquals(result.slug, "ramirez-trees-llc");
  const [form, calendar] = inserts;
  assertEquals([form.table, form.value.language, form.value.is_basic_form], ["crm_forms", "en", true]);
  assertEquals((form.value.fields as Row[]).length, 6);
  assertEquals(calendar.value.linked_form_id, "crm_forms-id");
  assertEquals(calendar.value.sms_reminders_enabled, true);
  assertEquals(calendar.value.timezone, "America/Chicago");
  assertEquals(calendar.value.availability, SCHEDULE);
  assertEquals([calendar.value.min_advance_hours, calendar.value.max_future_days], [12, 7]);
});

Deno.test("sin horario no manda disponibilidad (queda la de la base) y esquiva un slug ocupado", async () => {
  const { client, inserts } = fakeCalendarDb({ forms: [{ id: "form-viejo" }] }, ["ramirez-trees-llc"]);
  const result = await createBookingCalendar(client, { ...calendarInput, schedule: null });

  assertEquals(result.slug, "ramirez-trees-llc-2");
  assertEquals(inserts.length, 1);
  assertEquals(inserts[0].value.linked_form_id, "form-viejo");
  assert(!("availability" in inserts[0].value));
});

Deno.test("no crea un segundo calendario", async () => {
  const { client, inserts } = fakeCalendarDb({ calendars: [{ id: "cal-1", slug: "ya" }] });
  assertEquals(await createBookingCalendar(client, calendarInput), { id: "cal-1", slug: "ya" } as never);
  assertEquals(inserts.length, 0);
});

Deno.test("el perfil sale del onboarding: persona, ciudad y enlaces", async () => {
  const { client, writes } = fakeSupabase();
  await seedBusiness(client, {
    userId: "u1",
    contact: {
      name: "Carlos",
      phone: null,
      custom_fields: {
        [FORM]: {
          "ob-contact-name": "Carlos de la Cruz", "ob-city": "Houston", "ob-website": "www.cruztrees.com",
          "ob-fb-page-link": "no tengo", "ob-schedule": SCHEDULE,
        },
      },
    },
    fields: { contact_email: "carlos@cruztrees.com", timezone: undefined },
  });
  const profile = writes.find((w) => w.table === "crm_business_profile")!.value as Row;
  assertEquals(
    [profile.business_name, profile.first_name, profile.last_name, profile.city, profile.website, profile.contact_email],
    ["Carlos", "Carlos", "de la Cruz", "Houston", "https://www.cruztrees.com", "carlos@cruztrees.com"],
  );
  assert(!("facebook" in profile) && !("timezone" in profile) && !("contact_phone" in profile));
});

Deno.test("no pisa un perfil que ya existe", async () => {
  const { client, writes } = fakeSupabase({ profile: { id: "p1", contact_phone: "+1 999" } });
  await seedBusiness(client, { userId: "u1", contact, fields: { contact_phone: "+1 713 555 0101" } });
  assertEquals(writes.filter((w) => w.table === "crm_business_profile").length, 0);
});

Deno.test("los servicios del onboarding llegan limpios", () => {
  assertEquals(onboardingSeed(contact.custom_fields).services, ["Poda", "Remoción"]);
  assertEquals(onboardingSeed({}).services, []);
});

Deno.test("la contraseña del link público es el nombre del negocio todo junto", () => {
  assertEquals(calendarViewPassword("Geo tree service"), "Geotreeservice");
  assertEquals(calendarViewPassword("GH tree services and landscaping"), "Ghtreeservicesandlandscaping");
  assertEquals(calendarViewPassword("Elyer Home Services LLC"), "Elyerhomeservices");
  assertEquals(calendarViewPassword("Ramírez Trees, L.L.C."), "Ramireztrees");
  assertEquals(calendarViewPassword("Acme Co."), "Acmecalendar");
  assertEquals(calendarViewPassword("LLC"), "Llccalendar");
  assert(calendarViewPassword("x".repeat(100)).length <= 40);
});

Deno.test("enciende el link público con la RPC interna", async () => {
  const calls: unknown[] = [];
  const client = { rpc: (fn: string, args: unknown) => { calls.push([fn, args]); return Promise.resolve({ data: "tok", error: null }); } };
  assertEquals(await enableCalendarPublicView(client, { calendarId: "cal-1", businessName: "Geo tree service" }), "Geotreeservice");
  assertEquals(calls, [["admin_set_calendar_view_password", { p_calendar_id: "cal-1", p_password: "Geotreeservice" }]]);
});
