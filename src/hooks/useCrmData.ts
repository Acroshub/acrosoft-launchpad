import { useMemo } from "react";
import { useQuery, useQueries, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase, supabasePublic } from "@/lib/supabase";
import { patchWaConversation, removeWaConversation } from "@/lib/waCache";
import type {
  CrmContact,
  CrmAppointment,
  CrmBlockedSlot,
  CrmForm,
  CrmFormSubmission,
  CrmService,
  
  
  
  CrmSale,
  CrmCalendarConfig,
  CrmBusinessProfile,
  CrmContactNote,
  CrmContactAdAccount,
  CrmClientAccount,
  CrmStaff,
  CrmReminderConfig,
  CrmVideoCourse,
  CrmVideoModule,
  CrmVideo,
  CrmAIAgentConfig,
  CrmWaConversation,
  CrmWaMessage,
  CrmWaLabel,
  CrmWaSequence,
  SequenceStep,
  WaLastMessage,
  CrmWaFlow,
  CrmWaFlowFinalAction,
  CrmGoogleEvent,
  CrmSaasAccess,
  
  
  
  
  
  CrmWaTemplate,
  WaTemplateContext,
  WaTemplateButton,
  CrmWaCampaign,
  CrmWaCampaignLog,
  CrmWaInstantCampaign,
  CrmWaInstantCampaignLog,
  WaVarMap,
  WaAudienceFilter,
  WaCampaignStatus,
  CrmQuickReply,
} from "@/lib/supabase";
import { useAccount } from "./accountContext";
import { useAccountId, useCurrentUser, useIsMainAdmin, useStaffPermissions } from "./useAuth";

// ─── CONTACTS ──────────────────────────────────────────────────

export const useContacts = () => {
  const { user } = useCurrentUser();
  const account = useAccount();
  const staff = account?.viewingAs ? account.account.staff : null;
  return useQuery({
    // «Login as Staff»: la base de datos ve al superadmin, así que aquí se oculta lo que ese staff no recibiría.
    select: staff
      ? (contacts: CrmContact[]) => (staff.perm_contactos?.read ? contacts.filter((c) => !c.tags?.includes("VIP")) : [])
      : undefined,
    queryKey: ["crm_contacts", user?.id],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("crm_contacts")
        .select("*")
        .order("created_at", { ascending: false });
      if (error) throw error;
      return data as CrmContact[];
    },
    enabled: !!user,
  });
};

export const useCreateContact = () => {
  const qc = useQueryClient();
  const { ownerUserId } = useStaffPermissions();
  return useMutation({
    mutationFn: async (contact: Partial<CrmContact>) => {
      const { data, error } = await supabase
        .from("crm_contacts")
        .insert({ ...contact, user_id: ownerUserId! })
        .select()
        .single();
      if (error) throw error;
      return data as CrmContact;
    },
    onSuccess: (data) => {
      qc.invalidateQueries({ queryKey: ["crm_contacts"] });
    },
  });
};

export const useUpdateContact = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, ...updates }: Partial<CrmContact> & { id: string }) => {
      const { data, error } = await supabase
        .from("crm_contacts")
        .update(updates)
        .eq("id", id)
        .select()
        .single();
      if (error) throw error;
      return data as CrmContact;
    },
    onSuccess: (data) => {
      qc.invalidateQueries({ queryKey: ["crm_contacts"] });
    },
  });
};

export const useDeleteContact = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ id }: { id: string; name: string }) => {
      const { error } = await supabase.from("crm_contacts").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: (_, { id, name }) => {
      qc.invalidateQueries({ queryKey: ["crm_contacts"] });
      qc.invalidateQueries({ queryKey: ["crm_contact_memberships"] });
      qc.invalidateQueries({ queryKey: ["crm_all_contact_stages"] });
    },
  });
};

// ─── APPOINTMENTS ──────────────────────────────────────────────

export const useAppointments = (calendarId?: string | null) => {
  const { user } = useCurrentUser();
  return useQuery({
    queryKey: ["crm_appointments", user?.id, calendarId ?? null],
    queryFn: async () => {
      let q = supabase
        .from("crm_appointments")
        .select("*")
        .order("date", { ascending: true });
      if (calendarId) q = q.eq("calendar_id", calendarId);
      const { data, error } = await q;
      if (error) throw error;
      return data as CrmAppointment[];
    },
    enabled: !!user,
  });
};

function syncToGoogle(appointment_id: string, action: "create" | "update" | "delete") {
  supabase.functions.invoke("sync-to-google", { body: { appointment_id, action } })
    .catch((e) => console.warn("sync-to-google (non-fatal):", e));
}

export const useCreateAppointment = () => {
  const qc = useQueryClient();
  const { ownerUserId } = useStaffPermissions();
  return useMutation({
    mutationFn: async (appt: Partial<CrmAppointment>) => {
      const { data, error } = await supabase
        .from("crm_appointments")
        .insert({ ...appt, user_id: ownerUserId! })
        .select()
        .single();
      if (error) throw error;
      return data as CrmAppointment;
    },
    onSuccess: (data) => {
      qc.invalidateQueries({ queryKey: ["crm_appointments"] });
      syncToGoogle(data.id, "create");
    },
  });
};

export const useUpdateAppointment = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, ...updates }: Partial<CrmAppointment> & { id: string }) => {
      const { data, error } = await supabase
        .from("crm_appointments")
        .update(updates)
        .eq("id", id)
        .select()
        .single();
      if (error) throw error;
      return data as CrmAppointment;
    },
    onSuccess: (data) => {
      qc.invalidateQueries({ queryKey: ["crm_appointments"] });
      syncToGoogle(data.id, data.status === "cancelled" ? "delete" : "update");
    },
  });
};

export const useDeleteAppointment = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ id }: { id: string; name: string }) => {
      // Sync deletion to Google before removing from DB (needs google_event_id)
      await supabase.functions.invoke("sync-to-google", { body: { appointment_id: id, action: "delete" } })
        .catch(() => {});
      const { error } = await supabase.from("crm_appointments").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: (_, { id, name }) => {
      qc.invalidateQueries({ queryKey: ["crm_appointments"] });
    },
  });
};

// ─── BLOCKED SLOTS ─────────────────────────────────────────────

export const useBlockedSlots = (calendarId?: string | null) => {
  const { user } = useCurrentUser();
  return useQuery({
    queryKey: ["crm_blocked_slots", user?.id, calendarId ?? null],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("crm_blocked_slots")
        .select("*")
        .eq("calendar_id", calendarId!)
        .order("created_at", { ascending: false });
      if (error) throw error;
      return data as CrmBlockedSlot[];
    },
    enabled: !!user && !!calendarId,
  });
};

export const useCreateBlockedSlot = () => {
  const qc = useQueryClient();
  const { ownerUserId } = useStaffPermissions();
  return useMutation({
    mutationFn: async (slot: Partial<CrmBlockedSlot>) => {
      const { data, error } = await supabase
        .from("crm_blocked_slots")
        .insert({ ...slot, user_id: ownerUserId! })
        .select()
        .single();
      if (error) throw error;
      return data as CrmBlockedSlot;
    },
    onSuccess: (data) => {
      qc.invalidateQueries({ queryKey: ["crm_blocked_slots"] });
    },
  });
};

export const useDeleteBlockedSlot = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ id }: { id: string; name: string }) => {
      const { error } = await supabase.from("crm_blocked_slots").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: (_, { id, name }) => {
      qc.invalidateQueries({ queryKey: ["crm_blocked_slots"] });
    },
  });
};

export const useUpdateBlockedSlot = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (data: {
      id: string;
      type: "hours" | "fullday" | "range";
      reason: string | null;
      date: string | null;
      start_hour: number | null;
      start_minute: number;
      end_hour: number | null;
      end_minute: number;
      range_start: string | null;
      range_end: string | null;
    }) => {
      const { id, ...patch } = data;
      const { error } = await supabase.from("crm_blocked_slots").update(patch).eq("id", id);
      if (error) throw error;
    },
    onSuccess: (_, { id }) => {
      qc.invalidateQueries({ queryKey: ["crm_blocked_slots"] });
    },
  });
};

// ─── FORMS ─────────────────────────────────────────────────────

export const useForms = () => {
  const { user } = useCurrentUser();
  const { ownerUserId } = useStaffPermissions();
  return useQuery({
    queryKey: ["crm_forms", ownerUserId ?? user?.id],
    queryFn: async () => {
      const uid = ownerUserId ?? user!.id;
      const { data, error } = await supabase
        .from("crm_forms")
        .select("*")
        .eq("user_id", uid)
        .order("created_at", { ascending: false });
      if (error) throw error;
      return data as CrmForm[];
    },
    enabled: !!(ownerUserId ?? user?.id),
  });
};

export const useCreateForm = () => {
  const qc = useQueryClient();
  const { ownerUserId } = useStaffPermissions();
  return useMutation({
    mutationFn: async (form: Partial<CrmForm>) => {
      const { data, error } = await supabase
        .from("crm_forms")
        .insert({ ...form, user_id: ownerUserId! })
        .select()
        .single();
      if (error) throw error;
      return data as CrmForm;
    },
    onSuccess: (data) => {
      qc.invalidateQueries({ queryKey: ["crm_forms"] });
    },
  });
};

export const useUpdateForm = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, ...updates }: Partial<CrmForm> & { id: string }) => {
      const { data, error } = await supabase
        .from("crm_forms")
        .update(updates)
        .eq("id", id)
        .select()
        .single();
      if (error) throw error;
      return data as CrmForm;
    },
    onSuccess: (data) => {
      qc.invalidateQueries({ queryKey: ["crm_forms"] });
    },
  });
};

export const useDeleteForm = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ id }: { id: string; name: string }) => {
      const { error } = await supabase.from("crm_forms").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: (_, { id, name }) => {
      qc.invalidateQueries({ queryKey: ["crm_forms"] });
    },
  });
};

// ─── SERVICES ──────────────────────────────────────────────────

export const useServices = () => {
  const { user } = useCurrentUser();
  const { ownerUserId } = useStaffPermissions();
  return useQuery({
    queryKey: ["crm_services", ownerUserId ?? user?.id],
    queryFn: async () => {
      const uid = ownerUserId ?? user!.id;
      const { data, error } = await supabase
        .from("crm_services")
        .select("*")
        .eq("user_id", uid)
        .order("sort_order", { ascending: true, nullsFirst: false })
        .order("created_at", { ascending: true });
      if (error) throw error;
      return data as CrmService[];
    },
    enabled: !!(ownerUserId ?? user?.id),
  });
};

export const useCreateService = () => {
  const qc = useQueryClient();
  const accountId = useAccountId();
  return useMutation({
    mutationFn: async (service: Partial<CrmService>) => {
      const { data, error } = await supabase
        .from("crm_services")
        .insert({ ...service, user_id: accountId! })
        .select()
        .single();
      if (error) throw error;
      return data as CrmService;
    },
    onSuccess: (data) => {
      qc.invalidateQueries({ queryKey: ["crm_services"] });
    },
  });
};

export const useUpdateService = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, ...updates }: Partial<CrmService> & { id: string }) => {
      const { data, error } = await supabase
        .from("crm_services")
        .update(updates)
        .eq("id", id)
        .select()
        .single();
      if (error) throw error;
      return data as CrmService;
    },
    onSuccess: (data) => {
      qc.invalidateQueries({ queryKey: ["crm_services"] });
    },
  });
};

export const useDeleteService = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ id }: { id: string; name: string }) => {
      const { error } = await supabase.from("crm_services").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: (_, { id, name }) => {
      qc.invalidateQueries({ queryKey: ["crm_services"] });
    },
  });
};

// ─── SALES ─────────────────────────────────────────────────────

export const useSales = () => {
  const { user } = useCurrentUser();
  return useQuery({
    queryKey: ["crm_sales", user?.id],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("crm_sales")
        .select("*")
        .order("created_at", { ascending: false });
      if (error) throw error;
      return (data ?? []) as CrmSale[];
    },
    enabled: !!user,
  });
};

export const useCreateSale = () => {
  const qc = useQueryClient();
  const { ownerUserId } = useStaffPermissions();
  return useMutation({
    mutationFn: async (sale: Partial<CrmSale>) => {
      const { data, error } = await supabase
        .from("crm_sales")
        .insert({ ...sale, user_id: ownerUserId! })
        .select()
        .single();
      if (error) throw error;

      // Decrementar stock — la alerta de poco stock se dispara automáticamente
      // vía trigger de Postgres (trg_stock_alert_variants / trg_stock_alert_products)
      if (sale.product_id) {
        try {
          await supabase.rpc("decrement_sale_stock", {
            p_product_id: sale.product_id,
            p_variant_id: sale.product_variant_id ?? null,
          });
        } catch {
          // no-op — no bloquear el registro de venta si falla el decremento de stock
        }
      }

      return data as CrmSale;
    },
    onSuccess: (data) => {
      qc.invalidateQueries({ queryKey: ["crm_sales"] });
    },
  });
};

export const useAiPendingSales = () => {
  const { user } = useCurrentUser();
  const { ownerUserId } = useStaffPermissions();
  return useQuery({
    queryKey: ["ai_pending_sales", ownerUserId ?? user?.id],
    queryFn: async () => {
      const uid = ownerUserId ?? user?.id;
      if (!uid) return [];
      const { data, error } = await supabase
        .from("crm_sales")
        .select("id, amount, currency, product_name, service_name, wa_conversation_id, created_at, product_id, is_ai_sale, status")
        .eq("user_id", uid)
        .eq("is_ai_sale", true)
        .eq("status", "pending_review")
        .order("created_at", { ascending: false });
      if (error) throw error;
      return (data ?? []) as CrmSale[];
    },
    enabled: !!(ownerUserId ?? user?.id),
    refetchInterval: 30_000,
  });
};

export const useUpdateSale = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, justification, ...updates }: Partial<CrmSale> & { id: string; justification: string }) => {
      const { data, error } = await supabase
        .from("crm_sales")
        .update(updates)
        .eq("id", id)
        .select()
        .single();
      if (error) throw error;
      return { sale: data as CrmSale, justification };
    },
    onSuccess: ({ sale, justification }) => {
      qc.invalidateQueries({ queryKey: ["crm_sales"] });
      qc.invalidateQueries({ queryKey: ["ai_pending_sales"] });
    },
  });
};

export const useDeleteSale = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ id }: { id: string; contactName: string; serviceName: string; amount: number; justification: string }) => {
      const { error } = await supabase.from("crm_sales").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: (_, { id, contactName, serviceName, amount, justification }) => {
      qc.invalidateQueries({ queryKey: ["crm_sales"] });
    },
  });
};

// ─── CALENDAR CONFIG ───────────────────────────────────────────

/** Returns calendars owned by the admin (excludes SaaS client calendars that have a contact_id) */
export const useCalendars = () => {
  const { user } = useCurrentUser();
  const { ownerUserId } = useStaffPermissions();
  return useQuery({
    queryKey: ["crm_calendar_config", ownerUserId ?? user?.id],
    queryFn: async () => {
      const uid = ownerUserId ?? user!.id;
      const { data, error } = await supabase
        .from("crm_calendar_config")
        .select("*")
        .eq("user_id", uid)
        .is("contact_id", null)
        .order("created_at", { ascending: true });
      if (error) throw error;
      return (data ?? []) as CrmCalendarConfig[];
    },
    enabled: !!(ownerUserId ?? user?.id),
  });
};

export const useGoogleEvents = (calendarConfigId: string | null | undefined) => {
  const { user } = useCurrentUser();
  return useQuery({
    queryKey: ["crm_google_events", calendarConfigId],
    queryFn: async () => {
      const now = new Date().toISOString();
      const { data, error } = await supabase
        .from("crm_google_events")
        .select("*")
        .eq("calendar_config_id", calendarConfigId!)
        .gte("end_at", now)
        .order("start_at", { ascending: true });
      if (error) throw error;
      return (data ?? []) as CrmGoogleEvent[];
    },
    enabled: !!(user?.id && calendarConfigId),
    refetchInterval: 5 * 60 * 1000, // refetch every 5 min
  });
};


export const useCreateCalendarConfig = () => {
  const qc = useQueryClient();
  const { ownerUserId } = useStaffPermissions();
  return useMutation({
    mutationFn: async (config: Omit<Partial<CrmCalendarConfig>, "id" | "user_id" | "created_at">) => {
      const { data, error } = await supabase
        .from("crm_calendar_config")
        .insert({ ...config, user_id: ownerUserId! })
        .select()
        .single();
      if (error) throw error;
      return data as CrmCalendarConfig;
    },
    onSuccess: (data) => {
      qc.invalidateQueries({ queryKey: ["crm_calendar_config"] });
    },
  });
};

export const useUpdateCalendarConfig = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, ...config }: Partial<CrmCalendarConfig> & { id: string }) => {
      const { data, error } = await supabase
        .from("crm_calendar_config")
        .update(config)
        .eq("id", id)
        .select()
        .single();
      if (error) throw error;
      return data as CrmCalendarConfig;
    },
    onSuccess: (data) => {
      qc.invalidateQueries({ queryKey: ["crm_calendar_config"] });
    },
  });
};

/** Pone o cambia la contraseña del link público (lo activa si estaba apagado). */
export const useSetCalendarViewPassword = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ calendarId, password }: { calendarId: string; password: string }) => {
      const { error } = await supabase.rpc("set_calendar_view_password", {
        p_calendar_id: calendarId,
        p_password: password,
      });
      if (error) throw error;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["crm_calendar_config"] }),
  });
};

/** La contraseña del link público, para quien puede editar el calendario. null = no hay copia que mostrar.
 *  Es una mutación para pedirla solo al pulsar «Ver contraseña» y no dejarla en la caché de consultas. */
export const useRevealCalendarViewPassword = () =>
  useMutation({
    gcTime: 0,
    mutationFn: async (calendarId: string) => {
      const { data, error } = await supabase.rpc("get_calendar_view_password", { p_calendar_id: calendarId });
      if (error) throw error;
      return data as string | null;
    },
  });

export const useDeleteCalendarConfig = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase
        .from("crm_calendar_config")
        .delete()
        .eq("id", id);
      if (error) throw error;
    },
    onSuccess: (_, id) => {
      qc.invalidateQueries({ queryKey: ["crm_calendar_config"] });
    },
  });
};

// ─── BUSINESS PROFILE ──────────────────────────────────────────

export const useBusinessProfile = () => {
  const accountId = useAccountId();
  return useQuery({
    queryKey: ["crm_business_profile", accountId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("crm_business_profile")
        .select("*")
        .eq("user_id", accountId!)
        .single();
      if (error && error.code !== "PGRST116") throw error;
      return (data as CrmBusinessProfile) ?? null;
    },
    enabled: !!accountId,
  });
};

export const useUpsertBusinessProfile = () => {
  const qc = useQueryClient();
  const accountId = useAccountId();
  return useMutation({
    mutationFn: async (profile: Partial<CrmBusinessProfile>) => {
      const { data, error } = await supabase
        .from("crm_business_profile")
        .upsert({ ...profile, user_id: accountId! }, { onConflict: "user_id" })
        .select()
        .single();
      if (error) throw error;
      return data as CrmBusinessProfile;
    },
    onSuccess: (data) => {
      qc.invalidateQueries({ queryKey: ["crm_business_profile"] });
    },
  });
};

// ─── CONTACT NOTES ────────────────────────────────────────────

export const useContactNotes = (contactId: string | null) => {
  const { user } = useCurrentUser();
  return useQuery({
    queryKey: ["crm_contact_notes", contactId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("crm_contact_notes")
        .select("*")
        .eq("contact_id", contactId!)
        .order("created_at", { ascending: true });
      if (error) throw error;
      return data as CrmContactNote[];
    },
    enabled: !!user && !!contactId,
  });
};

export const useCreateContactNote = () => {
  const qc = useQueryClient();
  const { ownerUserId } = useStaffPermissions();
  return useMutation({
    mutationFn: async ({ contactId, body }: { contactId: string; body: string }) => {
      const { data, error } = await supabase
        .from("crm_contact_notes")
        .insert({ contact_id: contactId, user_id: ownerUserId!, body })
        .select()
        .single();
      if (error) throw error;
      return data as CrmContactNote;
    },
    onSuccess: (data) => {
      qc.invalidateQueries({ queryKey: ["crm_contact_notes", data.contact_id] });
    },
  });
};

export const useUpdateContactNote = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, body }: { id: string; body: string }) => {
      const { data, error } = await supabase
        .from("crm_contact_notes")
        .update({ body })
        .eq("id", id)
        .select()
        .single();
      if (error) throw error;
      return data as CrmContactNote;
    },
    onSuccess: (data) => {
      qc.invalidateQueries({ queryKey: ["crm_contact_notes", data.contact_id] });
    },
  });
};

export const useDeleteContactNote = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, contactId }: { id: string; contactId: string }) => {
      const { error } = await supabase.from("crm_contact_notes").delete().eq("id", id);
      if (error) throw error;
      return { id, contactId };
    },
    onSuccess: (data) => {
      qc.invalidateQueries({ queryKey: ["crm_contact_notes", data.contactId] });
    },
  });
};

// ─── CUENTAS PUBLICITARIAS (cliente SaaS) ─────────────────────

export const useContactAdAccounts = (contactId: string | null | undefined) => {
  const { user } = useCurrentUser();
  return useQuery({
    queryKey: ["crm_contact_ad_accounts", contactId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("crm_contact_ad_accounts")
        .select("*")
        .eq("contact_id", contactId!)
        .order("created_at", { ascending: true });
      if (error) throw error;
      return data as CrmContactAdAccount[];
    },
    enabled: !!user && !!contactId,
  });
};

/** Agrega una cuenta publicitaria (sin id) o cambia plataforma y link de una existente (con id). */
export const useSaveContactAdAccount = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: { id?: string; contactId: string; userId: string; platform: "facebook" | "google"; url: string }) => {
      const { data, error } = input.id
        ? await supabase.from("crm_contact_ad_accounts").update({ platform: input.platform, url: input.url }).eq("id", input.id).select().single()
        : await supabase.from("crm_contact_ad_accounts")
            .insert({ contact_id: input.contactId, user_id: input.userId, platform: input.platform, url: input.url }).select().single();
      if (error) throw error;
      return data as CrmContactAdAccount;
    },
    onSuccess: (data) => qc.invalidateQueries({ queryKey: ["crm_contact_ad_accounts", data.contact_id] }),
  });
};

export const useDeleteContactAdAccount = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, contactId }: { id: string; contactId: string }) => {
      const { error } = await supabase.from("crm_contact_ad_accounts").delete().eq("id", id);
      if (error) throw error;
      return { contactId };
    },
    onSuccess: ({ contactId }) => qc.invalidateQueries({ queryKey: ["crm_contact_ad_accounts", contactId] }),
  });
};

// ─── PUBLIC HOOKS (no auth required) ──────────────────────────────────────────

export const usePublicServices = (userId?: string | null, allowedIds?: string[]) =>
  useQuery({
    queryKey: ["public_services", userId, allowedIds?.join(",")],
    queryFn: async () => {
      if (!userId) return [];
      const { data, error } = await supabasePublic
        .from("crm_services")
        .select("*")
        .eq("user_id", userId)
        .eq("active", true)
        .order("sort_order", { ascending: true });
      if (error) throw error;
      const all = data as CrmService[];
      if (allowedIds?.length) return all.filter((s) => allowedIds.includes(s.id));
      return all;
    },
    enabled: !!userId,
  });

export const useLandingProfile = () =>
  useQuery({
    queryKey: ["landing_profile"],
    staleTime: 10 * 60 * 1000, // 10 min — keeps data during page navigation
    queryFn: async () => {
      const { data, error } = await supabasePublic
        .from("crm_business_profile")
        .select("user_id")
        .order("created_at", { ascending: true })
        .limit(1)
        .maybeSingle();
      if (error) throw error;
      return data as { user_id: string } | null;
    },
  });

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type PublicCalendarBranding = { color_primary: string; color_secondary: string; color_accent: string; logo_url: string | null; theme: string; timezone: string | null; business_name?: string | null };

export type PublicCalendarConfig = {
  calendar: CrmCalendarConfig;
  profile: PublicCalendarBranding | null;
  blockedSlots: CrmBlockedSlot[];
  formFields: any[] | null;
};

/** Both go through the `crm-calendar-book` Edge Function (service role, scoped by calendar_id) —
 *  RLS can't tell "the calendar I'm opening" from every calendar of every tenant, so anon
 *  reads on crm_calendar_config/crm_appointments/crm_blocked_slots/crm_business_profile/crm_forms
 *  were closed in the 2026-08-15 hardening. */
const callCalendarBook = async (payload: Record<string, unknown>) => {
  const res = await fetch(`${import.meta.env.VITE_SUPABASE_URL}/functions/v1/crm-calendar-book`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "apikey": import.meta.env.VITE_SUPABASE_ANON_KEY },
    body: JSON.stringify(payload),
  });
  const json = await res.json();
  if (!res.ok) throw new Error(json?.error ?? "Error de red");
  return json;
};

/** One call fetches everything CalendarRenderer needs besides the current month's
 *  appointments: calendar config, branding, blocked slots, and the linked form's fields. */
export const usePublicCalendar = (calendarId: string) =>
  useQuery({
    queryKey: ["public_calendar", calendarId],
    queryFn: async () => (await callCalendarBook({ action: "get_config", calendar_id: calendarId })) as PublicCalendarConfig,
    enabled: !!calendarId,
  });

type PublicAppointment = { date: string; hour: number; minute: number; duration_min: number };

/**
 * Citas ya tomadas de varios meses a la vez (el calendario público mira todo el rango reservable para saber si hay fechas en otros
 * meses y cuál es la primera libre). Cada mes es su propia consulta, con la misma clave de siempre, así que se reutiliza la caché.
 */
export const usePublicAppointments = (
  calendarId: string | null | undefined,
  months: { year: number; month: number }[],
) => {
  const results = useQueries({
    queries: months.map(({ year, month }) => ({
      queryKey: ["public_appointments", calendarId, year, month],
      queryFn: async () => {
        const { appointments } = await callCalendarBook({ action: "get_appointments", calendar_id: calendarId, year, month });
        return appointments as PublicAppointment[];
      },
      enabled: !!calendarId,
    })),
  });
  // La lista solo cambia cuando llegan datos nuevos (así quien la usa en useMemo no recalcula en cada render).
  const stamp = results.map((r) => r.dataUpdatedAt).join(",");
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const data = useMemo(() => results.flatMap((r) => r.data ?? []), [stamp]);
  return {
    data,
    // Mientras alguna consulta sigue en curso todavía no se sabe qué fechas están libres.
    isLoading: !!calendarId && results.some((r) => r.isPending),
  };
};

// ─── CLIENT ACCOUNTS ──────────────────────────────────────────────────────────

// Used by SaaS clients to check their own account status (e.g. disabled gate)
export const useMyClientAccount = () => {
  const { user } = useCurrentUser();
  const isSaasClient = user?.user_metadata?.account_type === "saas_client";
  return useQuery({
    queryKey: ["my_client_account", user?.id],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("crm_client_accounts")
        .select("id, status, admin_user_id")
        .eq("client_user_id", user!.id)
        .maybeSingle();
      if (error) throw error;
      return data as { id: string; status: string; admin_user_id: string } | null;
    },
    enabled: !!user && isSaasClient,
  });
};

// ¿Hay que bloquearle el CRM a este usuario? Sí si su servicio está suspendido: su propia cuenta de
// cliente deshabilitada, o es staff de un negocio suspendido (useMyClientAccount solo veía lo primero,
// y solo para account_type 'saas_client', así que el staff entraba como si nada). La decisión vive en
// la BD (my_access_blocked) para que sea la misma que aplica el ban de Auth y las Edge Functions.
// Se refresca para que una sesión ya abierta se bloquee sin recargar.
export const useMyAccessBlocked = () => {
  const { user } = useCurrentUser();
  return useQuery({
    queryKey: ["my_access_blocked", user?.id],
    queryFn: async () => {
      const { data, error } = await supabase.rpc("my_access_blocked");
      if (error) throw error;
      return data === true;
    },
    enabled: !!user,
    staleTime: 60_000,
    refetchInterval: 5 * 60_000,
    refetchOnWindowFocus: true,
  });
};

export const useClientAccounts = () => {
  const { user } = useCurrentUser();
  const { ownerUserId } = useStaffPermissions();
  const uid = ownerUserId ?? user?.id;
  return useQuery({
    queryKey: ["crm_client_accounts", uid],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("crm_client_accounts")
        .select("*")
        .eq("admin_user_id", uid!)
        .order("created_at", { ascending: false });
      if (error) throw error;
      return data as CrmClientAccount[];
    },
    enabled: !!uid,
  });
};

export const useAllContactTags = () =>
  useQuery({
    queryKey: ["crm_contact_tags"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("crm_contacts")
        .select("tags");
      if (error) throw error;
      const unique = [...new Set((data ?? []).flatMap((c: { tags: string[] }) => c.tags ?? []))].sort();
      return unique;
    },
  });

// ─── STAFF ────────────────────────────────────────────────────────────────────

/** Staff de la cuenta activa. Con includeAgency suma lo que el superadmin repartió en sus subcuentas. */
export const useStaff = ({ includeAgency = false }: { includeAgency?: boolean } = {}) => {
  const accountId = useAccountId();
  return useQuery({
    queryKey: ["crm_staff", accountId, includeAgency],
    queryFn: async () => {
      const query = supabase.from("crm_staff").select("*");
      const { data, error } = await (includeAgency
        ? query.or(`owner_user_id.eq.${accountId},added_by_agency.eq.true`)
        : query.eq("owner_user_id", accountId!)
      ).order("created_at", { ascending: false });
      if (error) throw error;
      return data as CrmStaff[];
    },
    enabled: !!accountId,
  });
};

/** Calendarios y formularios de una cuenta, para dar permisos uno por uno. */
export const useStaffItemOptions = (accountId: string) =>
  useQuery({
    queryKey: ["staff_item_options", accountId],
    queryFn: async () => {
      const { data, error } = await supabase.rpc("staff_item_options", { p_account: accountId });
      if (error) throw error;
      return (data ?? []) as { kind: "calendarios" | "formularios"; id: string; name: string }[];
    },
  });

export const useCreateStaff = () => {
  const qc = useQueryClient();
  const accountId = useAccountId();
  return useMutation({
    mutationFn: async (staff: Omit<CrmStaff, "id" | "created_at" | "owner_user_id" | "staff_user_id" | "status" | "perm_productos" | "added_by" | "added_by_name" | "added_by_agency"> & { owner_user_id?: string }) => {
      const { data, error } = await supabase
        .from("crm_staff")
        .insert({ ...staff, owner_user_id: staff.owner_user_id ?? accountId! })
        .select()
        .single();
      if (error) throw error;
      return data as CrmStaff;
    },
    onSuccess: (data) => {
      qc.invalidateQueries({ queryKey: ["crm_staff"] });
    },
  });
};

export const useUpdateStaff = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, ...updates }: Partial<CrmStaff> & { id: string }) => {
      const { data, error } = await supabase
        .from("crm_staff")
        .update(updates)
        .eq("id", id)
        .select()
        .single();
      if (error) throw error;
      return data as CrmStaff;
    },
    onSuccess: (data) => {
      qc.invalidateQueries({ queryKey: ["crm_staff"] });
    },
  });
};

export const useDeleteStaff = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ id }: { id: string; name: string }) => {
      const { error } = await supabase.from("crm_staff").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: (_, { id, name }) => {
      qc.invalidateQueries({ queryKey: ["crm_staff"] });
    },
  });
};

/**
 * Da acceso al CRM a un staff con una contraseña que pone quien lo agrega (Edge Function staff-access):
 * sin correo de invitación. Sin contraseña solo vincula a alguien que ya tiene usuario.
 */
export const useStaffAccess = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ staffId, password }: { staffId: string; password?: string }) => {
      const { data: { session } } = await supabase.auth.getSession();
      const res = await fetch(`${import.meta.env.VITE_SUPABASE_URL}/functions/v1/staff-access`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Authorization": `Bearer ${session?.access_token}`,
          "apikey": import.meta.env.VITE_SUPABASE_ANON_KEY,
        },
        body: JSON.stringify({ staff_id: staffId, ...(password ? { password } : {}) }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error ?? "No se pudo dar acceso");
      return json as { staff_user_id: string; created?: boolean; password_changed?: boolean; kept_password?: boolean };
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["crm_staff"] });
    },
  });
};

// ─── REMINDERS ────────────────────────────────────────────────────────────────

export const useReminderConfig = () => {
  const accountId = useAccountId();
  return useQuery({
    queryKey: ["crm_reminder_config", accountId],
    queryFn: async () => {
      const { data } = await supabase
        .from("crm_reminder_config")
        .select("*")
        .eq("user_id", accountId!)
        .maybeSingle();
      return (data as CrmReminderConfig) ?? null;
    },
    enabled: !!accountId,
  });
};

export const useUpsertReminderConfig = () => {
  const qc = useQueryClient();
  const accountId = useAccountId();
  return useMutation({
    mutationFn: async (config: Partial<CrmReminderConfig>) => {
      const { data, error } = await supabase
        .from("crm_reminder_config")
        .upsert({ ...config, user_id: accountId! }, { onConflict: "user_id" })
        .select()
        .single();
      if (error) throw error;
      return data as CrmReminderConfig;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["crm_reminder_config"] }),
  });
};

// ─── WHATSAPP CONFIG ────────────────────────────────────────────

export const useWhatsappConfig = () => {
  const { user } = useCurrentUser();
  return useQuery({
    queryKey: ["whatsapp_sessions", user?.id],
    queryFn: async () => {
      const { data } = await supabase
        .from("whatsapp_sessions")
        .select("id, status, phone_number")
        .eq("user_id", user!.id)
        .maybeSingle();
      return data as { id: string; status: string; phone_number: string | null } | null;
    },
    enabled: !!user,
    refetchInterval: 10_000,
  });
};

/** Returns true only when a WhatsApp session is actively connected */
export const useWhatsappEnabled = () => {
  const { data } = useWhatsappConfig();
  return data?.status === "connected";
};

const ACROSOFT_ADMIN_EMAIL = "e.daniel.acero.r@gmail.com";

export type AdminAlert = {
  id: string;
  type: string;
  user_id: string | null;
  message: string;
  metadata: Record<string, unknown> | null;
  created_at: string;
  /** Título corto. Las alertas viejas no lo tienen: se cae a una etiqueta por `type`. */
  title: string | null;
  severity: "critical" | "warning";
  /** Nombre del cliente SaaS afectado. null = problema global. */
  tenant_label: string | null;
  occurrences: number;
  last_occurred_at: string;
  resolved_at: string | null;
};

const ADMIN_ALERT_COLS =
  "id, type, user_id, message, metadata, created_at, title, severity, tenant_label, occurrences, last_occurred_at, resolved_at";

// Alertas administrativas persistentes (ej. relleno de caché insuficiente para
// un tenant). RLS ya restringe la lectura al superadmin — `enabled` evita la
// llamada de red para todos los demás roles.
export const useAdminAlerts = () => {
  const { user } = useCurrentUser();
  return useQuery({
    queryKey: ["admin_alerts"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("crm_admin_alerts")
        .select(ADMIN_ALERT_COLS)
        .is("resolved_at", null)
        .order("created_at", { ascending: false });
      if (error) return [];
      return data as AdminAlert[];
    },
    enabled: !!user && user.email === ACROSOFT_ADMIN_EMAIL,
    refetchInterval: 60_000,
  });
};

export const useResolveAdminAlert = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase
        .from("crm_admin_alerts")
        .delete()
        .eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["admin_alerts"] }),
  });
};

export const useMarkSalePaid = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, proof_url }: { id: string; proof_url?: string }) => {
      const { error } = await supabase
        .from("crm_sales")
        .update({ is_paid: true, paid_at: new Date().toISOString(), payment_proof_url: proof_url ?? null })
        .eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["crm_sales"] }),
  });
};

// ─── AI Agent ─────────────────────────────────────────────────────────────────

export const useAIAgentConfig = (userId?: string) => {
  const { user } = useCurrentUser();
  const effectiveId = userId ?? user?.id;
  return useQuery({
    queryKey: ["crm_ai_agent_config", effectiveId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("crm_ai_agent_config")
        .select("*")
        .eq("user_id", effectiveId!)
        .maybeSingle();
      if (error) throw error;
      return data as CrmAIAgentConfig | null;
    },
    enabled: !!effectiveId,
  });
};

export const useUpsertAIAgentConfig = () => {
  const qc = useQueryClient();
  const { user } = useCurrentUser();
  return useMutation({
    // targetUserId: cuando un staff edita el agente del dueño para el que trabaja,
    // el guardado debe ir a la fila del dueño (y por tanto validarse contra SU
    // límite de caracteres), no a la fila del staff logueado — de lo contrario el
    // upsert escribe silenciosamente en la cuenta equivocada.
    mutationFn: async ({ targetUserId, ...updates }: Partial<Omit<CrmAIAgentConfig, "id" | "user_id" | "created_at" | "updated_at" | "webhook_verify_token">> & { targetUserId?: string }) => {
      const uid = targetUserId ?? user!.id;
      // UPDATE primero, no upsert(): un upsert es un INSERT con ON CONFLICT DO
      // UPDATE, y Postgres dispara el trigger BEFORE INSERT de la fila candidata
      // ANTES de saber si habrá conflicto — como este payload nunca incluye
      // system_prompt_max_chars, esa columna toma su DEFAULT (7000) en esa fila
      // candidata, y el trigger de límite de caracteres compara contra ese
      // default en vez del valor real ya guardado (ej. 15000 para un tenant con
      // límite ampliado), rechazando guardados que sí deberían pasar. Un UPDATE
      // directo nunca pasa por esa fase: el trigger ve el NEW con los valores
      // reales de la fila existente.
      const { data: updated, error: updateErr } = await supabase
        .from("crm_ai_agent_config")
        .update(updates)
        .eq("user_id", uid)
        .select("id");
      if (updateErr) throw updateErr;
      if (updated && updated.length > 0) return;
      // No había fila para este user_id todavía (primera conexión) → crearla.
      const { error: insertErr } = await supabase
        .from("crm_ai_agent_config")
        .insert({ ...updates, user_id: uid });
      if (insertErr) throw insertErr;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["crm_ai_agent_config"] }),
  });
};

/**
 * Red de seguridad de las queries de la bandeja de WhatsApp.
 *
 * Quien las mantiene al día es `useWaRealtime`, no este intervalo: antes
 * refrescaban cada 3s y con 1.000+ conversaciones eso costaba ~300 MB de egress
 * al día por pestaña. Esto solo cubre el hueco si un evento de Realtime se
 * pierde sin que el socket llegue a caerse (una caída sí dispara resync al
 * reconectar). React Query pausa el intervalo con la pestaña en segundo plano,
 * así que solo corre mientras alguien está mirando.
 */
/**
 * Respaldo de Realtime para las LISTAS (conversaciones activas, archivadas y
 * previews). Cada vuelta trae todas las conversaciones del tenant, así que el
 * intervalo es largo: Realtime ya cubre la actualización inmediata y esto solo
 * repara una desincronización. `staleTime` igual al intervalo evita además que
 * cada vuelta a la pestaña dispare una descarga completa.
 */
const WA_LIST_REFETCH_MS = 15 * 60_000;

/**
 * Respaldo para los mensajes del chat abierto. Más corto que el de las listas:
 * son pocas filas y un retraso acá sí se nota si Realtime falla.
 */
const WA_FALLBACK_REFETCH_MS = 5 * 60_000;

/**
 * Columnas que la bandeja realmente consume. Va como literal (no concatenado)
 * porque supabase-js infiere el tipo del resultado analizando este string.
 */
const WA_CONVERSATION_LIST_COLUMNS = "id, user_id, phone, contact_name, contact_profile_pic, mode, active_flow_id, active_sequence_id, flow_step, assigned_to, last_message_at, created_at, unread_count, is_favorite, is_archived, ai_typing" as const;

export const useWaConversations = (userId?: string) => {
  const { user } = useCurrentUser();
  const effectiveId = userId ?? user?.id;
  return useQuery({
    queryKey: ["crm_wa_conversations", effectiveId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("crm_wa_conversations")
        // Columnas explícitas en vez de "*": la lista se recarga cada 5 min y al
        // enfocar la ventana, con todas las conversaciones del tenant en cada
        // vuelta, así que cada columna de más se paga muchas veces al día.
        // `triggered_flow_ids` no lo usa el frontend y es de las más pesadas.
        .select(WA_CONVERSATION_LIST_COLUMNS)
        .eq("user_id", effectiveId!)
        .eq("is_archived", false)
        .order("last_message_at", { ascending: false, nullsFirst: false });
      if (error) throw error;
      return (data ?? []) as CrmWaConversation[];
    },
    enabled: !!effectiveId,
    refetchInterval: WA_LIST_REFETCH_MS,
    staleTime: WA_LIST_REFETCH_MS,
    refetchOnWindowFocus: true,
  });
};

// Preview del último mensaje de cada conversación, para la lista de chats. Una sola consulta a la
// vista `crm_wa_conversation_last_message` (un renglón por conversación) en vez de una por chat.
// Solo se consulta al abrir la bandeja: después, `useWaRealtime` parchea cada preview con el
// mensaje que viene en el evento, sin volver a traer la vista entera.
export const useWaLastMessages = (userId?: string) => {
  const { user } = useCurrentUser();
  const effectiveId = userId ?? user?.id;
  return useQuery({
    queryKey: ["wa_last_messages", effectiveId],
    queryFn: async () => {
      // Sin filtro por usuario a propósito: la vista es security_invoker, así que las políticas RLS
      // de crm_wa_messages (dueño + staff con permiso) ya acotan las filas visibles.
      const { data, error } = await supabase
        .from("crm_wa_conversation_last_message")
        .select("conversation_id, role, media_type, content");
      if (error) throw error;
      const byConversation: Record<string, WaLastMessage> = {};
      for (const row of (data ?? []) as WaLastMessage[]) byConversation[row.conversation_id] = row;
      return byConversation;
    },
    enabled: !!effectiveId,
    refetchInterval: WA_LIST_REFETCH_MS,
    staleTime: WA_LIST_REFETCH_MS,
    refetchOnWindowFocus: true,
  });
};

export const useArchivedWaConversations = (userId?: string) => {
  const { user } = useCurrentUser();
  const effectiveId = userId ?? user?.id;
  return useQuery({
    queryKey: ["crm_wa_conversations_archived", effectiveId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("crm_wa_conversations")
        .select("*")
        .eq("user_id", effectiveId!)
        .eq("is_archived", true)
        .order("last_message_at", { ascending: false, nullsFirst: false });
      if (error) throw error;
      return (data ?? []) as CrmWaConversation[];
    },
    enabled: !!effectiveId,
    refetchInterval: WA_LIST_REFETCH_MS,
    staleTime: WA_LIST_REFETCH_MS,
    refetchOnWindowFocus: true,
  });
};

export const useMarkConversationRead = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (conversationId: string) => {
      const { error } = await supabase
        .from("crm_wa_conversations")
        .update({ unread_count: 0 })
        .eq("id", conversationId);
      if (error) throw error;
    },
    // Parche puntual en vez de invalidar la lista: esto se dispara en cada
    // apertura de chat, y con 1.000+ conversaciones invalidar costaba un
    // refetch completo cada vez. El evento de Realtime confirma la fila después.
    onSuccess: (_data, conversationId) =>
      patchWaConversation(qc, conversationId, { unread_count: 0 }),
  });
};

export const useMarkConversationUnread = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase
        .from("crm_wa_conversations")
        .update({ unread_count: 1 })
        .eq("id", id);
      if (error) throw error;
    },
    onSuccess: (_data, id) => patchWaConversation(qc, id, { unread_count: 1 }),
  });
};

export const useArchiveConversation = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, value }: { id: string; value: boolean }) => {
      const { error } = await supabase
        .from("crm_wa_conversations")
        .update({ is_archived: value })
        .eq("id", id);
      if (error) throw error;
    },
    // `patchWaConversation` mueve la fila entre la lista de activas y la de
    // archivadas, así que no hace falta invalidar ninguna de las dos.
    onSuccess: (_data, { id, value }) => patchWaConversation(qc, id, { is_archived: value }),
  });
};

export const useWaMessages = (conversationId: string | null) => {
  const { user } = useCurrentUser();
  return useQuery({
    queryKey: ["crm_wa_messages", conversationId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("crm_wa_messages")
        .select("*")
        .eq("conversation_id", conversationId!)
        .order("created_at", { ascending: true });
      if (error) throw error;
      return (data ?? []) as CrmWaMessage[];
    },
    enabled: !!user && !!conversationId,
    // Sin polling: el historial se trae entero al abrir el chat y a partir de
    // ahí `useWaRealtime` va agregando cada mensaje nuevo desde el evento.
    // Respaldo más corto que el de las listas: son pocas filas por chat y un
    // mensaje que tarda en aparecer se nota mucho más que una lista desfasada.
    refetchInterval: WA_FALLBACK_REFETCH_MS,
    refetchOnWindowFocus: true,
  });
};

export const useSetWaConversationMode = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, mode }: { id: string; mode: 'AI' | 'HUMAN' }) => {
      // Tomar el control también detiene el flujo en curso: si no, seguiría avanzando con los
      // mensajes del cliente aunque ya lo atienda una persona.
      const { error } = await supabase
        .from("crm_wa_conversations")
        .update(mode === 'HUMAN' ? { mode, active_flow_id: null, flow_step: 0, active_sequence_id: null } : { mode })
        .eq("id", id);
      if (error) throw error;
    },
    onSuccess: (_data, { id, mode }) => patchWaConversation(qc, id, mode === 'HUMAN' ? { mode, active_flow_id: null, flow_step: 0, active_sequence_id: null } : { mode }),
  });
};

export const useDeleteWaConversation = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase
        .from("crm_wa_conversations")
        .delete()
        .eq("id", id);
      if (error) throw error;
    },
    // Realtime no propaga este borrado (los DELETE solo traen la PK y no pasan
    // el filtro `user_id` del canal), así que la fila se saca a mano. En las
    // pestañas de otros agentes reaparece hasta el próximo resync.
    onSuccess: (_data, id) => {
      removeWaConversation(qc, id);
      qc.removeQueries({ queryKey: ["crm_wa_messages", id] });
    },
  });
};

export const useToggleFavorite = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, value }: { id: string; value: boolean }) => {
      const { error } = await supabase
        .from("crm_wa_conversations")
        .update({ is_favorite: value })
        .eq("id", id);
      if (error) throw error;
    },
    onSuccess: (_data, { id, value }) => patchWaConversation(qc, id, { is_favorite: value }),
  });
};

export const useAssignConversation = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ conversationId, staffId }: { conversationId: string; staffId: string | null }) => {
      const { error } = await supabase
        .from("crm_wa_conversations")
        .update({ assigned_to: staffId })
        .eq("id", conversationId);
      if (error) throw error;
    },
    onSuccess: (_data, { conversationId, staffId }) =>
      patchWaConversation(qc, conversationId, { assigned_to: staffId }),
  });
};

// ─── WhatsApp Labels ──────────────────────────────────────────────────────────

// Los borradores (etiquetas sugeridas sin configurar) solo se piden desde Ajustes: no deben aparecer al etiquetar chats.
export const useWaLabels = (userId?: string, includeDrafts = false) => {
  const { user } = useCurrentUser();
  const effectiveId = userId ?? user?.id;
  return useQuery({
    queryKey: ["wa_labels", effectiveId, includeDrafts],
    queryFn: async () => {
      if (!effectiveId) return [] as CrmWaLabel[];
      let q = supabase
        .from("crm_wa_labels")
        .select("*")
        .eq("user_id", effectiveId);
      if (!includeDrafts) q = q.eq("status", "active");
      const { data } = await q.order("created_at");
      return (data ?? []) as CrmWaLabel[];
    },
    enabled: !!effectiveId,
  });
};

export const useUpsertWaLabel = () => {
  const { user } = useCurrentUser();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (label: { id?: string; name: string; color: string; hint?: string | null; remove_hint?: string | null; meta_event?: string | null; product_id?: string | null; status?: "active" | "draft"; duplicated_from?: string | null }) => {
      // Guardar una etiqueta desde el editor la activa (status solo se baja a "draft" si se pide explícitamente).
      const extra = {
        meta_event: label.meta_event ?? null, product_id: label.product_id ?? null, status: label.status ?? "active",
        // Al guardar una copia deja de serlo: se pasa null para soltar el vínculo con el original.
        ...(label.duplicated_from !== undefined ? { duplicated_from: label.duplicated_from } : {}),
      };
      if (label.id) {
        const { data, error } = await supabase
          .from("crm_wa_labels")
          .update({ name: label.name, color: label.color, hint: label.hint ?? null, remove_hint: label.remove_hint ?? null, ...extra })
          .eq("id", label.id)
          .select()
          .single();
        if (error) throw error;
        return data;
      } else {
        const { data, error } = await supabase
          .from("crm_wa_labels")
          .insert({ name: label.name, color: label.color, hint: label.hint ?? null, remove_hint: label.remove_hint ?? null, ...extra, user_id: user!.id })
          .select()
          .single();
        if (error) throw error;
        return data;
      }
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["wa_labels"] }),
  });
};

export const useDeleteWaLabel = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from("crm_wa_labels").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["wa_labels"] });
      qc.invalidateQueries({ queryKey: ["wa_conv_labels_all"] });
      qc.invalidateQueries({ queryKey: ["wa_conv_labels"] });
    },
  });
};

export const useAllConversationLabels = (userId?: string) => {
  const { user } = useCurrentUser();
  const effectiveId = userId ?? user?.id;
  return useQuery({
    queryKey: ["wa_conv_labels_all", effectiveId],
    queryFn: async () => {
      if (!effectiveId) return {} as Record<string, CrmWaLabel[]>;
      const { data } = await supabase
        .from("crm_wa_conversation_labels")
        .select("conversation_id, crm_wa_labels(id, name, color, hint, user_id, created_at)");
      const map: Record<string, CrmWaLabel[]> = {};
      for (const row of data ?? []) {
        const label = (row as any).crm_wa_labels as CrmWaLabel | null;
        if (!label) continue;
        const cid = row.conversation_id as string;
        if (!map[cid]) map[cid] = [];
        map[cid].push(label);
      }
      return map;
    },
    enabled: !!effectiveId,
  });
};

export const useConversationLabels = (conversationId?: string) => {
  return useQuery({
    queryKey: ["wa_conv_labels", conversationId],
    queryFn: async () => {
      if (!conversationId) return [] as CrmWaLabel[];
      const { data } = await supabase
        .from("crm_wa_conversation_labels")
        .select("label_id, crm_wa_labels(id, name, color, hint, user_id, created_at)")
        .eq("conversation_id", conversationId);
      return (data ?? []).map((r: any) => r.crm_wa_labels as CrmWaLabel).filter(Boolean);
    },
    enabled: !!conversationId,
  });
};

export const useToggleConversationLabel = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ conversationId, labelId, active }: { conversationId: string; labelId: string; active: boolean }) => {
      if (active) {
        await supabase
          .from("crm_wa_conversation_labels")
          .upsert({ conversation_id: conversationId, label_id: labelId }, { ignoreDuplicates: true });
      } else {
        await supabase
          .from("crm_wa_conversation_labels")
          .delete()
          .eq("conversation_id", conversationId)
          .eq("label_id", labelId);
      }
    },
    onSuccess: (_d, vars) => {
      qc.invalidateQueries({ queryKey: ["wa_conv_labels", vars.conversationId] });
      qc.invalidateQueries({ queryKey: ["wa_conv_labels_all"] });
    },
  });
};

export const useSearchWaMessages = (query: string) => {
  return useQuery({
    queryKey: ["wa_message_search", query],
    queryFn: async () => {
      if (query.length < 3) return [];
      const { data } = await supabase
        .from("crm_wa_messages")
        .select("id, content, created_at, role, conversation_id, crm_wa_conversations(id, contact_name, phone)")
        .ilike("content", `%${query}%`)
        .not("content", "ilike", "[notif]%")
        .order("created_at", { ascending: false })
        .limit(20);
      // El embed de una relación N:1 vuelve tipado como array por defecto — en runtime
      // Supabase devuelve un único objeto (o null) para este join, no un array.
      return (data ?? []) as unknown as Array<{
        id: string;
        content: string;
        created_at: string;
        role: string;
        conversation_id: string;
        crm_wa_conversations: { id: string; contact_name: string | null; phone: string } | null;
      }>;
    },
    enabled: query.length >= 3,
    staleTime: 30_000,
  });
};


// ─── Onboarding status ────────────────────────────────────────────────────────
export const useOnboardingStatus = () => {
  const { data: profile } = useBusinessProfile();

  const flags = (profile?.onboarding_flags ?? {}) as Record<string, boolean>;

  const step1 = !!(profile?.first_name && profile?.last_name && profile?.contact_email && profile?.contact_phone);
  const step2 = !!(profile?.business_name && profile?.description);

  const allDone = step1 && step2;
  const requiredDone = step1;
  const completed = [step1, step2].filter(Boolean).length;

  return { step1, step2, allDone, requiredDone, completed, flags, profile };
};

// ─── B18-1 · Acceso SaaS ─────────────────────────────────────────────────────

export const useSaasAccess = (contactId: string | null) => {
  const { user } = useCurrentUser();
  return useQuery({
    queryKey: ["crm_saas_access", contactId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("crm_saas_access")
        .select("*")
        .eq("contact_id", contactId!)
        .maybeSingle();
      if (error) throw error;
      return data as CrmSaasAccess | null;
    },
    enabled: !!contactId && !!user,
  });
};

/** Clientes con SaaS (activos y pausados) y su tiempo de servicio, para «Tiempo de servicio» en Inicio. Solo el superadmin. */
export const useSaasServiceTimes = (enabled = true) => {
  const { user } = useCurrentUser();
  return useQuery({
    queryKey: ["crm_saas_access", "service_times", user?.id],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("crm_saas_access")
        .select("contact_id, status, service_starts_at, service_ends_at");
      if (error) throw error;
      return (data ?? []) as Pick<CrmSaasAccess, "contact_id" | "status" | "service_starts_at" | "service_ends_at">[];
    },
    enabled: enabled && !!user,
  });
};

/** Guarda (o quita, con null) el tiempo de servicio de un cliente. No toca el acceso SaaS. */
export const useUpdateServiceTime = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ contact_id, service_starts_at, service_ends_at }: {
      contact_id: string; service_starts_at: string | null; service_ends_at: string | null;
    }) => {
      const { data, error } = await supabase
        .from("crm_saas_access")
        .update({ service_starts_at, service_ends_at })
        .eq("contact_id", contact_id)
        .select("contact_id");
      if (error) throw error;
      // La política de seguridad no da error si la fila no es tuya: simplemente no actualiza nada.
      if (!data?.length) throw new Error("No se pudo guardar el tiempo de servicio");
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["crm_saas_access"] }),
  });
};

export const useActivateSaasClient = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (payload: {
      contact_id: string;
      notes?: string | null;
      /** Solo al crear la cuenta: "phone" = con su número y sin invitación. Default: invitación por email. */
      login_method?: "email" | "phone";
      /** Solo al crear la cuenta: deja listo el calendario de reservas con el horario de «Onboarding Acros». */
      calendar?: { timezone: string };
    }) => {
      const { data, error } = await supabase.functions.invoke("activate-saas-client", {
        body: payload,
      });
      if (data?.error) throw new Error(data.error);
      if (error) {
        // En respuestas no-2xx el mensaje del servidor viene en el Response que trae el error.
        const body = await (error as { context?: Response }).context?.json?.().catch(() => null);
        throw body?.error ? new Error(body.error) : error;
      }
      return data as {
        success: boolean; client_user_id: string; is_new_user: boolean;
        phone_login_ready?: boolean; calendar_ready?: boolean; calendar_slug?: string | null;
        calendar_password?: string; automations_created?: number;
      };
    },
    onSuccess: (_data, variables) => {
      qc.invalidateQueries({ queryKey: ["crm_saas_access", variables.contact_id] });
      qc.invalidateQueries({ queryKey: ["crm_saas_access", "service_times"] });
      qc.invalidateQueries({ queryKey: ["crm_client_accounts"] });
    },
  });
};

/**
 * Pausa o reactiva la cuenta SaaS de un contacto. Es el ÚNICO camino para hacerlo: siempre a mano, sin depender de planes,
 * fechas ni ventas. El RPC cambia el acceso y la cuenta juntos (o ninguno); de la cuenta cuelga el bloqueo real.
 */
export const useSetSaasPaused = () => {
  const qc = useQueryClient();
  const accountCtx = useAccount();
  return useMutation({
    mutationFn: async ({ contact_id, paused }: { contact_id: string; paused: boolean }) => {
      const { error } = await supabase.rpc("set_saas_paused", { p_contact_id: contact_id, p_paused: paused });
      if (error) throw error;
      // Solo para mover la cuenta de grupo en el selector: si falla, se verá al recargar.
      const { data } = await supabase.from("crm_client_accounts").select("client_user_id").eq("contact_id", contact_id).maybeSingle();
      return (data?.client_user_id as string | null | undefined) ?? null;
    },
    onSuccess: (accountId, { paused }) => {
      if (accountId) accountCtx?.patchSuspended(accountId, paused);
      qc.invalidateQueries({ queryKey: ["crm_saas_access"] });
      qc.invalidateQueries({ queryKey: ["crm_client_accounts"] });
    },
  });
};

/** Notas internas del acceso SaaS. No cambia si está activo o pausado. */
export const useUpdateSaasNotes = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ contact_id, notes }: { contact_id: string; notes: string | null }) => {
      const { data, error } = await supabase
        .from("crm_saas_access")
        .update({ notes, updated_at: new Date().toISOString() })
        .eq("contact_id", contact_id)
        .select("contact_id");
      if (error) throw error;
      if (!data?.length) throw new Error("No se pudieron guardar las notas");
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["crm_saas_access"] }),
  });
};

// ─── B18-4: WA Sequences (Secuencias de Mensajes) ────────────────────────────

export const useWaSequences = (userId?: string) => {
  const { user } = useCurrentUser();
  const effectiveId = userId ?? user?.id;
  return useQuery({
    queryKey: ["wa_sequences", effectiveId],
    queryFn: async () => {
      if (!effectiveId) return [] as CrmWaSequence[];
      const { data } = await supabase
        .from("crm_wa_sequences")
        .select("*")
        .eq("user_id", effectiveId)
        .order("created_at");
      return (data ?? []) as CrmWaSequence[];
    },
    enabled: !!effectiveId,
  });
};

export const useUpsertWaSequence = () => {
  const { user } = useCurrentUser();
  const qc = useQueryClient();
  return useMutation({
    // `steps` solo se escribe al PUBLICAR; el autoguardado escribe `draft_steps`, así que la versión
    // que corre en las conversaciones reales nunca queda a medio editar. Se mandan únicamente los
    // campos presentes: un autoguardado no debe tocar `steps` ni `status`.
    mutationFn: async (seq: {
      id?: string; name: string;
      steps?: SequenceStep[];
      draft_steps?: SequenceStep[] | null;
      status?: "draft" | "published";
    }) => {
      const fields: Record<string, unknown> = { name: seq.name };
      if (seq.steps !== undefined) fields.steps = seq.steps;
      if (seq.draft_steps !== undefined) fields.draft_steps = seq.draft_steps;
      if (seq.status !== undefined) fields.status = seq.status;
      if (seq.id) {
        const { data, error } = await supabase
          .from("crm_wa_sequences")
          .update({ ...fields, updated_at: new Date().toISOString() })
          .eq("id", seq.id)
          .select()
          .single();
        if (error) throw error;
        return data;
      } else {
        const { data, error } = await supabase
          .from("crm_wa_sequences")
          .insert({ ...fields, user_id: user!.id })
          .select()
          .single();
        if (error) throw error;
        return data;
      }
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["wa_sequences"] });
      qc.invalidateQueries({ queryKey: ["supported_countries"] });
    },
  });
};

export const useDeleteWaSequence = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      // `crm_wa_flows.sequence_id` tiene FK ON DELETE SET NULL, pero
      // `country_sequences` es JSONB y no la tiene: sin esta limpieza quedan
      // flujos apuntando a una secuencia que ya no existe, y el runtime deja de
      // responder a los contactos de ese país sin ningún aviso.
      //
      // Vive en la mutación, no en la pantalla, porque una secuencia se borra
      // desde Flujos Y desde Seguimiento y Envíos: cuando la limpieza estaba
      // solo en Flujos, borrarla desde el otro sitio dejaba los flujos rotos.
      const { data: flows } = await supabase
        .from("crm_wa_flows")
        .select("id, country_sequences")
        .not("country_sequences", "is", null);

      for (const f of flows ?? []) {
        const rows = (f.country_sequences ?? []) as { country_code: string; sequence_id: string }[];
        if (!rows.some(cs => cs.sequence_id === id)) continue;
        const { error } = await supabase
          .from("crm_wa_flows")
          .update({ country_sequences: rows.filter(cs => cs.sequence_id !== id) })
          .eq("id", f.id);
        if (error) throw error;
      }

      const { error } = await supabase.from("crm_wa_sequences").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["wa_sequences"] });
      qc.invalidateQueries({ queryKey: ["wa_flows"] });
      qc.invalidateQueries({ queryKey: ["supported_countries"] });
    },
  });
};

// ─── B18-5: WA Flows (Flow Builder) ──────────────────────────────────────────

export const useWaFlows = () => {
  const { user } = useCurrentUser();
  return useQuery({
    queryKey: ["wa_flows", user?.id],
    queryFn: async () => {
      if (!user?.id) return [] as CrmWaFlow[];
      const { data } = await supabase
        .from("crm_wa_flows")
        .select("*")
        .eq("user_id", user.id)
        .order("created_at");
      return (data ?? []) as CrmWaFlow[];
    },
    enabled: !!user?.id,
  });
};

export const useUpsertWaFlow = () => {
  const { user } = useCurrentUser();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (flow: {
      id?: string
      name: string
      trigger_text: string
      sequence_id: string | null
      final_action: CrmWaFlowFinalAction
      is_active: boolean
      trigger_once: boolean
      flow_trigger_type: "new_conversation" | "intent"
      country_sequences: { country_code: string; sequence_id: string }[]
      product_id: string | null
      duplicated_from?: string | null
      status: "draft" | "published"
      draft_step: number
    }) => {
      const fields = {
        name: flow.name,
        trigger_text: flow.trigger_text,
        sequence_id: flow.sequence_id,
        final_action: flow.final_action,
        is_active: flow.is_active,
        trigger_once: flow.trigger_once,
        flow_trigger_type: flow.flow_trigger_type,
        country_sequences: flow.country_sequences,
        product_id: flow.product_id,
        ...(flow.duplicated_from !== undefined ? { duplicated_from: flow.duplicated_from } : {}),
        status: flow.status,
        draft_step: flow.draft_step,
      };
      if (flow.id) {
        const { data, error } = await supabase
          .from("crm_wa_flows")
          .update({ ...fields, updated_at: new Date().toISOString() })
          .eq("id", flow.id)
          .select()
          .single();
        if (error) throw error;
        return data;
      } else {
        const { data, error } = await supabase
          .from("crm_wa_flows")
          .insert({ ...fields, user_id: user!.id })
          .select()
          .single();
        if (error) throw error;
        return data;
      }
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["wa_flows"] }),
  });
};

export const useDeleteWaFlow = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from("crm_wa_flows").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["wa_flows"] }),
  });
};

export const useToggleWaFlow = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, is_active }: { id: string; is_active: boolean }) => {
      const { error } = await supabase
        .from("crm_wa_flows")
        .update({ is_active, updated_at: new Date().toISOString() })
        .eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["wa_flows"] }),
  });
};

// ─── WhatsApp Templates ───────────────────────────────────────────────────────

export const useWaTemplates = (context?: WaTemplateContext) => {
  const { user } = useCurrentUser();
  const { ownerUserId } = useStaffPermissions();
  const effectiveId = ownerUserId ?? user?.id;
  return useQuery({
    queryKey: ["crm_wa_templates", effectiveId, context ?? "all"],
    enabled: !!effectiveId,
    queryFn: async () => {
      let q = supabase
        .from("crm_wa_templates")
        .select("*")
        .eq("user_id", effectiveId!)
        .order("created_at", { ascending: false });
      if (context) q = q.eq("usage_context", context);
      const { data, error } = await q;
      if (error) throw error;
      return (data ?? []) as CrmWaTemplate[];
    },
  });
};

export const useCreateWaTemplate = () => {
  const qc = useQueryClient();
  const { user } = useCurrentUser();
  const { ownerUserId } = useStaffPermissions();
  const effectiveId = ownerUserId ?? user?.id;
  return useMutation({
    mutationFn: async (template: Omit<CrmWaTemplate, "id" | "user_id" | "created_at" | "updated_at" | "meta_template_id" | "meta_status" | "rejection_reason">) => {
      if (!effectiveId) throw new Error("No user");
      const { data, error } = await supabase
        .from("crm_wa_templates")
        .insert({ ...template, user_id: effectiveId })
        .select()
        .single();
      if (error) throw error;
      return data as CrmWaTemplate;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["crm_wa_templates", effectiveId] }),
  });
};

export const useUpdateWaTemplate = () => {
  const qc = useQueryClient();
  const { user } = useCurrentUser();
  const { ownerUserId } = useStaffPermissions();
  const effectiveId = ownerUserId ?? user?.id;
  return useMutation({
    mutationFn: async ({ id, ...patch }: Partial<CrmWaTemplate> & { id: string }) => {
      const { data, error } = await supabase
        .from("crm_wa_templates")
        .update({ ...patch, updated_at: new Date().toISOString() })
        .eq("id", id)
        .select()
        .single();
      if (error) throw error;
      return data as CrmWaTemplate;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["crm_wa_templates", effectiveId] }),
  });
};

export const useDeleteWaTemplate = () => {
  const qc = useQueryClient();
  const { user } = useCurrentUser();
  const { ownerUserId } = useStaffPermissions();
  const effectiveId = ownerUserId ?? user?.id;
  return useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from("crm_wa_templates").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["crm_wa_templates", effectiveId] }),
  });
};

// ─── WA Campaigns ─────────────────────────────────────────────────────────────

export const useWaCampaigns = () => {
  const { user } = useCurrentUser();
  return useQuery({
    queryKey: ["wa_campaigns", user?.id],
    enabled: !!user?.id,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("crm_wa_campaigns")
        .select("*, crm_wa_templates(name, body_text, language)")
        .eq("user_id", user!.id)
        .order("created_at", { ascending: false });
      if (error) throw error;
      return (data ?? []) as CrmWaCampaign[];
    },
  });
};

export const useWaCampaignLogs = (campaignId: string | null) => {
  return useQuery({
    queryKey: ["wa_campaign_logs", campaignId],
    enabled: !!campaignId,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("crm_wa_campaign_logs")
        .select("*")
        .eq("campaign_id", campaignId!)
        .order("sent_at", { ascending: false });
      if (error) throw error;
      return (data ?? []) as CrmWaCampaignLog[];
    },
  });
};

type CreateCampaignPayload = {
  template_id: string;
  name: string;
  variable_map: WaVarMap;
  audience_type: "all" | "include" | "exclude";
  audience_filters: WaAudienceFilter[];
  audience_match?: CrmWaCampaign["audience_match"];
  send_mode?: "instant" | "scheduled";
  timezone_mode?: "user" | "contact" | null;
  target_local_time?: string | null;
  target_date?: string | null;
  user_timezone?: string | null;
  scheduled_at?: string | null;
  status?: CrmWaCampaign["status"];
};

export const useCreateWaCampaign = () => {
  const qc = useQueryClient();
  const { user } = useCurrentUser();
  return useMutation({
    mutationFn: async (payload: CreateCampaignPayload) => {
      const { data, error } = await supabase
        .from("crm_wa_campaigns")
        .insert({ status: "draft", ...payload, user_id: user!.id })
        .select()
        .single();
      if (error) throw error;
      return data as CrmWaCampaign;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["wa_campaigns", user?.id] }),
  });
};

export const useUpdateWaCampaignStatus = () => {
  const qc = useQueryClient();
  const { user } = useCurrentUser();
  return useMutation({
    mutationFn: async ({ id, status, sent_count, failed_count, total_contacts, completed_at }: {
      id: string; status: WaCampaignStatus;
      sent_count?: number; failed_count?: number;
      total_contacts?: number; completed_at?: string;
    }) => {
      const { error } = await supabase
        .from("crm_wa_campaigns")
        .update({ status, sent_count, failed_count, total_contacts, completed_at })
        .eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["wa_campaigns", user?.id] }),
  });
};

export const useDeleteWaCampaign = () => {
  const qc = useQueryClient();
  const { user } = useCurrentUser();
  return useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from("crm_wa_campaigns").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["wa_campaigns", user?.id] }),
  });
};

// ─── Instant Campaigns (Dentro de 24h) ───────────────────────────────────────

export type ActiveConv = { id: string; phone: string; contact_name: string | null; label_ids: string[] }

export const useWaActiveConversations = (windowHours: number) => {
  const { user } = useCurrentUser();
  const { ownerUserId } = useStaffPermissions();
  const uid = ownerUserId ?? user?.id;
  const cutoff = new Date(Date.now() - windowHours * 60 * 60 * 1000).toISOString();
  return useQuery({
    queryKey: ["wa_active_conversations", uid, windowHours],
    enabled: !!uid,
    staleTime: 30_000,
    queryFn: async () => {
      const { data: convs } = await supabase
        .from("crm_wa_conversations")
        .select("id, phone, contact_name")
        .eq("user_id", uid!)
        .gt("last_message_at", cutoff);

      if (!convs?.length) return [] as ActiveConv[];

      const { data: labelLinks } = await supabase
        .from("crm_wa_conversation_labels")
        .select("conversation_id, label_id")
        .in("conversation_id", convs.map(c => c.id));

      const labelsByConv = new Map<string, string[]>();
      for (const link of labelLinks ?? []) {
        const arr = labelsByConv.get(link.conversation_id) ?? [];
        arr.push(link.label_id);
        labelsByConv.set(link.conversation_id, arr);
      }

      return convs.map(c => ({
        ...c,
        label_ids: labelsByConv.get(c.id) ?? [],
      })) as ActiveConv[];
    },
  });
};

// Teléfonos de TODAS las conversaciones (no solo las activas). Se usa para
// estimar la audiencia real de un envío: ~20% de las conversaciones no tienen
// ficha de contacto, así que contar solo crm_contacts las dejaba fuera.
export const useWaConversationPhones = () => {
  const { user } = useCurrentUser();
  const { ownerUserId } = useStaffPermissions();
  const uid = ownerUserId ?? user?.id;
  return useQuery({
    queryKey: ["wa_conversation_phones", uid],
    enabled: !!uid,
    staleTime: 60_000,
    queryFn: async () => {
      // PostgREST corta en 1000 filas; este proyecto ya tiene más conversaciones
      // que eso, y el corte no da error — simplemente devolvería menos gente.
      type Row = { id: string; phone: string; contact_name: string | null; contact_id: string | null };
      const PAGE = 1000;
      const out: Row[] = [];
      for (let from = 0; ; from += PAGE) {
        const { data, error } = await supabase
          .from("crm_wa_conversations")
          .select("id, phone, contact_name, contact_id")
          .eq("user_id", uid!)
          .not("phone", "is", null)
          .neq("phone", "")
          .range(from, from + PAGE - 1);
        if (error) throw error;
        const rows = (data ?? []) as Row[];
        out.push(...rows);
        if (rows.length < PAGE) break;
      }
      return out;
    },
  });
};

// Qué conversación tiene qué etiqueta del Agente IA. Se usa para calcular la
// audiencia de un envío en el cliente sin tener que preguntar al backend.
export const useWaConversationLabelLinks = () => {
  const { user } = useCurrentUser();
  const { ownerUserId } = useStaffPermissions();
  const uid = ownerUserId ?? user?.id;
  return useQuery({
    queryKey: ["wa_conversation_label_links", uid],
    enabled: !!uid,
    staleTime: 60_000,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("crm_wa_conversation_labels")
        .select("conversation_id, label_id");
      if (error) throw error;
      return (data ?? []) as { conversation_id: string; label_id: string }[];
    },
  });
};

export const useInstantCampaigns = () => {
  const { user } = useCurrentUser();
  const { ownerUserId } = useStaffPermissions();
  const uid = ownerUserId ?? user?.id;
  return useQuery({
    queryKey: ["wa_instant_campaigns", uid],
    enabled: !!uid,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("crm_wa_instant_campaigns")
        .select("*")
        .order("created_at", { ascending: false });
      if (error) throw error;
      return (data ?? []) as CrmWaInstantCampaign[];
    },
  });
};

export const useInstantCampaignLogs = (campaignId: string | null) => {
  return useQuery({
    queryKey: ["wa_instant_campaign_logs", campaignId],
    enabled: !!campaignId,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("crm_wa_instant_campaign_logs")
        .select("*")
        .eq("campaign_id", campaignId!)
        .order("created_at", { ascending: true });
      if (error) throw error;
      return (data ?? []) as CrmWaInstantCampaignLog[];
    },
  });
};

export const useCreateInstantCampaign = () => {
  const qc = useQueryClient();
  const { user } = useCurrentUser();
  const { ownerUserId } = useStaffPermissions();
  const uid = ownerUserId ?? user?.id;
  return useMutation({
    mutationFn: async (payload: Omit<CrmWaInstantCampaign, "id" | "user_id" | "total_contacts" | "sent_count" | "failed_count" | "created_at">) => {
      if (!uid) throw new Error("No user");
      const { data, error } = await supabase
        .from("crm_wa_instant_campaigns")
        .insert({ ...payload, user_id: uid })
        .select()
        .single();
      if (error) throw error;
      return data as CrmWaInstantCampaign;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["wa_instant_campaigns", uid] }),
  });
};

export const useDeleteInstantCampaign = () => {
  const qc = useQueryClient();
  const { user } = useCurrentUser();
  const { ownerUserId } = useStaffPermissions();
  const uid = ownerUserId ?? user?.id;
  return useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from("crm_wa_instant_campaigns").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["wa_instant_campaigns", uid] }),
  });
};

// ─── WA Automations ───────────────────────────────────────────────────────────

import type { CrmWaAutomation, CrmWaAutomationQueueItem } from "@/lib/supabase";

export const useWaAutomations = () => {
  const { user } = useCurrentUser();
  const { ownerUserId } = useStaffPermissions();
  const uid = ownerUserId ?? user?.id;
  return useQuery({
    queryKey: ["wa_automations", uid],
    enabled: !!uid,
    staleTime: 30_000,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("crm_wa_automations")
        .select("*")
        .eq("user_id", uid!)
        .order("created_at", { ascending: false });
      if (error) throw error;
      return (data ?? []) as CrmWaAutomation[];
    },
  });
};

export const useCreateWaAutomation = () => {
  const qc = useQueryClient();
  const { user } = useCurrentUser();
  const { ownerUserId } = useStaffPermissions();
  const uid = ownerUserId ?? user?.id;
  return useMutation({
    mutationFn: async (payload: Omit<CrmWaAutomation, "id" | "user_id" | "sent_count" | "skipped_count" | "failed_count" | "created_at">) => {
      if (!uid) throw new Error("No user");
      const { data, error } = await supabase
        .from("crm_wa_automations")
        .insert({ ...payload, user_id: uid })
        .select()
        .single();
      if (error) throw error;
      return data as CrmWaAutomation;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["wa_automations", uid] }),
  });
};

export const useUpdateWaAutomation = () => {
  const qc = useQueryClient();
  const { user } = useCurrentUser();
  const { ownerUserId } = useStaffPermissions();
  const uid = ownerUserId ?? user?.id;
  return useMutation({
    mutationFn: async ({ id, ...patch }: Partial<CrmWaAutomation> & { id: string }) => {
      const { data, error } = await supabase
        .from("crm_wa_automations")
        .update(patch)
        .eq("id", id)
        .eq("user_id", uid!)
        .select()
        .single();
      if (error) throw error;
      return data as CrmWaAutomation;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["wa_automations", uid] }),
  });
};

export const useDeleteWaAutomation = () => {
  const qc = useQueryClient();
  const { user } = useCurrentUser();
  const { ownerUserId } = useStaffPermissions();
  const uid = ownerUserId ?? user?.id;
  return useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase
        .from("crm_wa_automations")
        .delete()
        .eq("id", id)
        .eq("user_id", uid!);
      if (error) throw error;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["wa_automations", uid] }),
  });
};

export const useAutomationQueue = (automationId: string | null) => {
  const { user } = useCurrentUser();
  const { ownerUserId } = useStaffPermissions();
  const uid = ownerUserId ?? user?.id;
  return useQuery({
    queryKey: ["wa_automation_queue", uid, automationId],
    enabled: !!uid && !!automationId,
    staleTime: 15_000,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("crm_wa_automation_queue")
        .select("*")
        .eq("automation_id", automationId!)
        .order("created_at", { ascending: false })
        .limit(100);
      if (error) throw error;
      return (data ?? []) as CrmWaAutomationQueueItem[];
    },
  });
};

// ─── Quick Replies (B19-9) ────────────────────────────────────────────────────
export const useQuickReplies = () => {
  const { user } = useCurrentUser();
  return useQuery({
    queryKey: ["crm_quick_replies", user?.id],
    queryFn: async () => {
      if (!user?.id) return [] as CrmQuickReply[];
      const { data, error } = await supabase
        .from("crm_quick_replies")
        .select("*")
        .eq("user_id", user.id)
        .order("shortcut");
      if (error) throw error;
      return (data ?? []) as CrmQuickReply[];
    },
    enabled: !!user?.id,
  });
};

export const useUpsertQuickReply = () => {
  const { user } = useCurrentUser();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (reply: { id?: string; shortcut: string; content: string; media_url?: string | null; media_type?: string | null; media_filename?: string | null }) => {
      const fields = {
        shortcut: reply.shortcut.trim(),
        content: reply.content.trim(),
        media_url: reply.media_url ?? null,
        media_type: reply.media_type ?? null,
        media_filename: reply.media_filename ?? null,
      };
      if (reply.id) {
        const { error } = await supabase
          .from("crm_quick_replies")
          .update(fields)
          .eq("id", reply.id);
        if (error) throw error;
      } else {
        const { error } = await supabase
          .from("crm_quick_replies")
          .insert({ user_id: user!.id, ...fields });
        if (error) throw error;
      }
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["crm_quick_replies"] }),
  });
};

export const useDeleteQuickReply = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from("crm_quick_replies").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["crm_quick_replies"] }),
  });
};

// ─── Conversation Media (B19-10) ─────────────────────────────────────────────
export const useConversationMedia = (conversationId: string | null) => {
  const { user } = useCurrentUser();
  return useQuery({
    queryKey: ["crm_wa_messages", conversationId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("crm_wa_messages")
        .select("*")
        .eq("conversation_id", conversationId!)
        .order("created_at", { ascending: true });
      if (error) throw error;
      return (data ?? []) as CrmWaMessage[];
    },
    enabled: !!user && !!conversationId,
    select: (msgs) => msgs.filter(m => !!m.media_url && (m.media_type === "image" || m.media_type === "document")),
  });
};

// ─── TAREAS (tableros tipo Kanban) ────────────────────────────────────────────
import type { CrmTaskBoard, CrmTask } from "@/lib/supabase";
import type { TaskMove } from "@/lib/taskOrder";

export const useTaskBoards = () => {
  const accountId = useAccountId();
  return useQuery({
    queryKey: ["crm_task_boards", accountId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("crm_task_boards")
        .select("*")
        .eq("user_id", accountId!)
        .order("created_at", { ascending: true });
      if (error) throw error;
      return data as CrmTaskBoard[];
    },
    enabled: !!accountId,
  });
};

export const useCreateTaskBoard = () => {
  const qc = useQueryClient();
  const accountId = useAccountId();
  return useMutation({
    mutationFn: async (board: Pick<CrmTaskBoard, "name" | "columns">) => {
      const { data, error } = await supabase
        .from("crm_task_boards")
        .insert({ ...board, user_id: accountId! })
        .select()
        .single();
      if (error) throw error;
      return data as CrmTaskBoard;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["crm_task_boards"] }),
  });
};

/** Aplica un cambio al instante en los tableros que ya están en memoria. */
const patchBoardCache = (qc: ReturnType<typeof useQueryClient>, id: string, patch: Partial<CrmTaskBoard>) =>
  qc.setQueriesData<CrmTaskBoard[]>({ queryKey: ["crm_task_boards"] }, (old) =>
    old?.map((b) => (b.id === id ? { ...b, ...patch } : b)));

/** Aplica un cambio al instante en las tareas que ya están en memoria (de cualquier tablero). */
const mapTasksCache = (qc: ReturnType<typeof useQueryClient>, fn: (tasks: CrmTask[]) => CrmTask[]) =>
  qc.setQueriesData<CrmTask[]>({ queryKey: ["crm_tasks"] }, (old) => (old ? fn(old) : old));

// Los cambios de Tareas son optimistas: la pantalla se actualiza al momento y la base se guarda
// detrás. Si el guardado falla, se vuelve a leer la verdad de la base y el llamador avisa.

export const useUpdateTaskBoard = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, ...patch }: Partial<CrmTaskBoard> & { id: string }) => {
      const { error } = await supabase.from("crm_task_boards").update(patch).eq("id", id);
      if (error) throw error;
    },
    onMutate: async ({ id, ...patch }) => {
      qc.cancelQueries({ queryKey: ["crm_task_boards"] });
      patchBoardCache(qc, id, patch);
    },
    onError: () => qc.invalidateQueries({ queryKey: ["crm_task_boards"] }),
  });
};

export const useDeleteTaskBoard = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ id }: { id: string }) => {
      const { error } = await supabase.from("crm_task_boards").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["crm_task_boards"] });
      qc.invalidateQueries({ queryKey: ["crm_tasks"] });
    },
  });
};

export const useTasks = (boardId: string | null) => {
  const accountId = useAccountId();
  return useQuery({
    queryKey: ["crm_tasks", boardId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("crm_tasks")
        .select("*")
        .eq("board_id", boardId!)
        .order("position", { ascending: true })
        .order("created_at", { ascending: true });
      if (error) throw error;
      return data as CrmTask[];
    },
    enabled: !!accountId && !!boardId,
  });
};

export const useCreateTask = () => {
  const qc = useQueryClient();
  const accountId = useAccountId();
  return useMutation({
    mutationFn: async (task: { id: string; created_at: string } & Pick<CrmTask, "board_id" | "title" | "description" | "priority" | "stage"> & { contact_id?: string | null; position?: number }) => {
      const { error } = await supabase
        .from("crm_tasks")
        .insert({ ...task, user_id: accountId!, position: task.position ?? 0 });
      if (error) throw error;
    },
    onMutate: async (task) => {
      qc.cancelQueries({ queryKey: ["crm_tasks", task.board_id] });
      const optimistic: CrmTask = {
        description: null, priority: null, contact_id: null, position: 0,
        ...task, user_id: accountId!,
      };
      qc.setQueryData<CrmTask[]>(["crm_tasks", task.board_id], (old) => [...(old ?? []), optimistic]);
    },
    onError: (_e, task) => qc.invalidateQueries({ queryKey: ["crm_tasks", task.board_id] }),
  });
};

export const useUpdateTask = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, ...patch }: Partial<CrmTask> & { id: string }) => {
      const { error } = await supabase.from("crm_tasks").update(patch).eq("id", id);
      if (error) throw error;
    },
    onMutate: async ({ id, ...patch }) => {
      qc.cancelQueries({ queryKey: ["crm_tasks"] });
      mapTasksCache(qc, (tasks) => tasks.map((t) => (t.id === id ? { ...t, ...patch } : t)));
    },
    onError: () => qc.invalidateQueries({ queryKey: ["crm_tasks"] }),
  });
};

export const useDeleteTask = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ id }: { id: string; boardId: string }) => {
      const { error } = await supabase.from("crm_tasks").delete().eq("id", id);
      if (error) throw error;
    },
    onMutate: async ({ id, boardId }) => {
      qc.cancelQueries({ queryKey: ["crm_tasks", boardId] });
      qc.setQueryData<CrmTask[]>(["crm_tasks", boardId], (old) => old?.filter((t) => t.id !== id));
    },
    onError: (_e, { boardId }) => qc.invalidateQueries({ queryKey: ["crm_tasks", boardId] }),
  });
};

/** Cambia el nombre de una columna en todas sus tarjetas. */
export const useBatchUpdateTaskStage = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ boardId, oldStage, newStage }: { boardId: string; oldStage: string; newStage: string }) => {
      const { error } = await supabase
        .from("crm_tasks")
        .update({ stage: newStage })
        .eq("board_id", boardId)
        .eq("stage", oldStage);
      if (error) throw error;
    },
    onMutate: async ({ boardId, oldStage, newStage }) => {
      qc.cancelQueries({ queryKey: ["crm_tasks", boardId] });
      qc.setQueryData<CrmTask[]>(["crm_tasks", boardId], (old) =>
        old?.map((t) => (t.stage === oldStage ? { ...t, stage: newStage } : t)));
    },
    onError: (_e, { boardId }) => qc.invalidateQueries({ queryKey: ["crm_tasks", boardId] }),
  });
};


/**
 * Mueve y reordena tarjetas. Se ve al instante (escribe en memoria de forma síncrona, antes de
 * cualquier espera) y se guarda en la base en una sola petición, solo con las tarjetas que cambiaron.
 * Si falla, vuelve a leer la verdad de la base y relanza el error para que el llamador avise.
 */
export const useMoveTasks = () => {
  const qc = useQueryClient();
  return async (boardId: string, moves: TaskMove[]) => {
    if (moves.length === 0) return;
    const key = ["crm_tasks", boardId];
    const byId = new Map(moves.map((m) => [m.id, m]));
    qc.cancelQueries({ queryKey: key });
    const current = qc.getQueryData<CrmTask[]>(key) ?? [];
    const updated = current.filter((t) => byId.has(t.id)).map((t) => ({ ...t, ...byId.get(t.id)! }));
    qc.setQueryData<CrmTask[]>(key, current.map((t) => (byId.has(t.id) ? { ...t, ...byId.get(t.id)! } : t)));
    const { error } = await supabase.from("crm_tasks").upsert(updated, { onConflict: "id" });
    if (error) {
      qc.invalidateQueries({ queryKey: key });
      throw error;
    }
  };
};

// ─── RECORDATORIOS PUSH (programados, solo superadmin) ────────────────────────
import type { CrmPushReminder } from "@/lib/supabase";

/** Los recordatorios de la cuenta: pendientes y los de los últimos 30 días. Filtrar por contacto o tarea en el cliente. */
export const usePushReminders = () => {
  const accountId = useAccountId();
  const isMainAdmin = useIsMainAdmin();
  return useQuery({
    queryKey: ["crm_push_reminders", accountId],
    queryFn: async () => {
      const since = new Date(Date.now() - 30 * 86_400_000).toISOString();
      const { data, error } = await supabase
        .from("crm_push_reminders")
        .select("*")
        .eq("user_id", accountId!)
        .or(`status.eq.pending,remind_at.gte.${since}`)
        .order("remind_at", { ascending: true });
      if (error) throw error;
      return data as CrmPushReminder[];
    },
    enabled: !!accountId && isMainAdmin,
  });
};

export const useCreatePushReminder = () => {
  const qc = useQueryClient();
  const accountId = useAccountId();
  return useMutation({
    mutationFn: async (r: Pick<CrmPushReminder, "id" | "created_at" | "title" | "message" | "remind_at"> & { contact_id?: string | null; task_id?: string | null; timezone?: string | null }) => {
      const { error } = await supabase.from("crm_push_reminders").insert({ ...r, user_id: accountId! });
      if (error) throw error;
    },
    onMutate: async (r) => {
      qc.cancelQueries({ queryKey: ["crm_push_reminders"] });
      const optimistic: CrmPushReminder = {
        contact_id: null, task_id: null, status: "pending", sent_at: null, error: null,
        ...r, user_id: accountId!,
      };
      qc.setQueryData<CrmPushReminder[]>(["crm_push_reminders", accountId], (old) =>
        [...(old ?? []), optimistic].sort((a, b) => a.remind_at.localeCompare(b.remind_at)));
    },
    onError: () => qc.invalidateQueries({ queryKey: ["crm_push_reminders"] }),
  });
};

/** Cambia el texto, la hora o la zona de un recordatorio. Si ya se había enviado (o falló), vuelve a quedar pendiente. */
export const useUpdatePushReminder = () => {
  const qc = useQueryClient();
  const accountId = useAccountId();
  return useMutation({
    mutationFn: async ({ id, ...changes }: Pick<CrmPushReminder, "id" | "message" | "remind_at"> & { timezone: string | null }) => {
      const { error } = await supabase
        .from("crm_push_reminders")
        .update({ ...changes, status: "pending", sent_at: null, error: null })
        .eq("id", id);
      if (error) throw error;
    },
    onMutate: async ({ id, ...changes }) => {
      qc.cancelQueries({ queryKey: ["crm_push_reminders"] });
      qc.setQueryData<CrmPushReminder[]>(["crm_push_reminders", accountId], (old) =>
        old
          ?.map((r) => (r.id === id ? { ...r, ...changes, status: "pending" as const, sent_at: null, error: null } : r))
          .sort((a, b) => a.remind_at.localeCompare(b.remind_at)));
    },
    onError: () => qc.invalidateQueries({ queryKey: ["crm_push_reminders"] }),
  });
};

export const useDeletePushReminder = () => {
  const qc = useQueryClient();
  const accountId = useAccountId();
  return useMutation({
    mutationFn: async ({ id }: { id: string }) => {
      const { error } = await supabase.from("crm_push_reminders").delete().eq("id", id);
      if (error) throw error;
    },
    onMutate: async ({ id }) => {
      qc.cancelQueries({ queryKey: ["crm_push_reminders"] });
      qc.setQueryData<CrmPushReminder[]>(["crm_push_reminders", accountId], (old) => old?.filter((r) => r.id !== id));
    },
    onError: () => qc.invalidateQueries({ queryKey: ["crm_push_reminders"] }),
  });
};

// ─── OPTIMIZACIONES de clientes (solo superadmin) ─────────────────────────────
import type { Optimization } from "@/lib/optimization";

export const useOptimizations = () => {
  const accountId = useAccountId();
  const isMainAdmin = useIsMainAdmin();
  return useQuery({
    queryKey: ["crm_optimizations", accountId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("crm_optimizations")
        .select("id, contact_id, done_on, follow_up_days")
        .eq("user_id", accountId!)
        .order("done_on", { ascending: false });
      if (error) throw error;
      return data as Optimization[];
    },
    enabled: !!accountId && isMainAdmin,
  });
};

/**
 * Registra un día de optimización con sus recordatorios push (en una sola transacción). Los pendientes de optimizaciones
 * anteriores del mismo cliente se quitan: el cambio nuevo manda.
 */
export const useRegisterOptimization = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ contact_id, done_on, days, reminders }: {
      contact_id: string; done_on: string; days: number[];
      reminders: { remind_at: string; title: string; message: string }[];
    }) => {
      const { error } = await supabase.rpc("register_optimization", {
        p_contact_id: contact_id, p_done_on: done_on, p_days: days, p_reminders: reminders, p_replace_pending: true,
      });
      if (error) throw error;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["crm_optimizations"] });
      qc.invalidateQueries({ queryKey: ["crm_push_reminders"] });
    },
  });
};

/** Borra un registro equivocado; sus recordatorios se van con él. */
export const useDeleteOptimization = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ id }: { id: string }) => {
      const { error } = await supabase.from("crm_optimizations").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["crm_optimizations"] });
      qc.invalidateQueries({ queryKey: ["crm_push_reminders"] });
    },
  });
};
