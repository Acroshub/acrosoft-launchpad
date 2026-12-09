// Datos de las Automatizaciones (sección Automatizaciones). Solo el superadmin: la base de datos no deja a nadie más.
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/lib/supabase";
import { useAccountId } from "./useAuth";
import { useAccount } from "./accountContext";
import type { Step, TriggerConfig, TriggerType } from "../../supabase/functions/_shared/automation-core";

export type AutomationStatus = "draft" | "active" | "paused";

export interface CrmAutomation {
  id: string;
  user_id: string;
  name: string;
  status: AutomationStatus;
  trigger_type: TriggerType | null;
  trigger_config: TriggerConfig;
  steps: Step[];
  activated_at: string | null;
  runs_count: number;
  last_run_at: string | null;
  errors_count: number;
  last_error: string | null;
  last_error_at: string | null;
  created_at: string;
  updated_at: string;
}

/** Fila del listado (con la cuenta a la que pertenece). */
export interface AutomationSummary {
  id: string;
  user_id: string;
  account_name: string;
  is_own: boolean;
  name: string;
  status: AutomationStatus;
  trigger_type: TriggerType | null;
  runs_count: number;
  last_run_at: string | null;
  errors_count: number;
  last_error: string | null;
  last_error_at: string | null;
  updated_at: string;
}

export interface AdminWaTemplate {
  id: string;
  name: string;
  language: string;
  body_text: string | null;
  variable_labels: Record<string, string> | null;
}

const LIST_COLUMNS = "id, user_id, name, status, trigger_type, runs_count, last_run_at, errors_count, last_error, last_error_at, updated_at";

/**
 * En la cuenta principal: las de todas las cuentas (para el filtro por subcuenta; las ajenas solo se listan).
 * Dentro de una subcuenta: solo las suyas.
 */
export const useAutomations = () => {
  const accountId = useAccountId();
  const ctx = useAccount();
  const isMain = ctx?.account.isMain ?? true;
  return useQuery({
    queryKey: ["crm_automations", accountId, isMain],
    enabled: !!accountId,
    queryFn: async (): Promise<AutomationSummary[]> => {
      if (isMain) {
        const { data, error } = await supabase.rpc("admin_automations_overview");
        if (error) throw error;
        return ((data ?? []) as AutomationSummary[]).map((a) => ({ ...a, is_own: a.user_id === accountId }));
      }
      const { data, error } = await supabase
        .from("crm_automations").select(LIST_COLUMNS).eq("user_id", accountId!).order("updated_at", { ascending: false });
      if (error) throw error;
      return ((data ?? []) as Omit<AutomationSummary, "account_name" | "is_own">[])
        .map((a) => ({ ...a, account_name: ctx?.account.name ?? "", is_own: true }));
    },
  });
};

export const useAutomation = (id: string | null) =>
  useQuery({
    queryKey: ["crm_automation", id],
    enabled: !!id,
    queryFn: async () => {
      const { data, error } = await supabase.from("crm_automations").select("*").eq("id", id!).single();
      if (error) throw error;
      const a = data as CrmAutomation;
      return { ...a, trigger_config: a.trigger_config ?? {}, steps: Array.isArray(a.steps) ? a.steps : [] };
    },
  });

export const useCreateAutomation = () => {
  const qc = useQueryClient();
  const accountId = useAccountId();
  return useMutation({
    mutationFn: async (init: Partial<Pick<CrmAutomation, "name" | "trigger_type" | "trigger_config" | "steps">> = {}) => {
      const { data, error } = await supabase
        .from("crm_automations")
        .insert({ user_id: accountId!, name: init.name ?? "Nueva automatización", status: "draft",
                  trigger_type: init.trigger_type ?? null, trigger_config: init.trigger_config ?? {}, steps: init.steps ?? [] })
        .select("*").single();
      if (error) throw error;
      return data as CrmAutomation;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["crm_automations"] }),
  });
};

export const useUpdateAutomation = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, ...patch }: Partial<CrmAutomation> & { id: string }) => {
      const { data, error } = await supabase.from("crm_automations").update(patch).eq("id", id).select("*").single();
      if (error) throw error;
      return data as CrmAutomation;
    },
    onSuccess: (data) => {
      qc.setQueryData(["crm_automation", data.id], { ...data, steps: Array.isArray(data.steps) ? data.steps : [] });
      qc.invalidateQueries({ queryKey: ["crm_automations"] });
    },
  });
};

export const useDeleteAutomation = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from("crm_automations").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["crm_automations"] }),
  });
};

/** Plantillas aprobadas del WhatsApp del superadmin (también desde una subcuenta). */
export const useAdminWaTemplates = () =>
  useQuery({
    queryKey: ["admin_wa_templates"],
    queryFn: async () => {
      const { data, error } = await supabase.rpc("admin_wa_templates");
      if (error) throw error;
      return (data ?? []) as AdminWaTemplate[];
    },
    staleTime: 5 * 60_000,
  });
