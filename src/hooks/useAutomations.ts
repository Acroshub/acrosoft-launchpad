// Datos de las Automatizaciones (sección Automatizaciones). Solo el superadmin: la base de datos no deja a nadie más.
import { useQuery, useMutation, useQueryClient, type QueryClient } from "@tanstack/react-query";
import { supabase } from "@/lib/supabase";
import { useAccountId } from "./useAuth";
import { useAccount } from "./accountContext";
import type { Step, Trigger } from "../../supabase/functions/_shared/automation-core";

export type AutomationStatus = "draft" | "active" | "paused";

export interface CrmAutomation {
  id: string;
  user_id: string;
  name: string;
  status: AutomationStatus;
  triggers: Trigger[];
  steps: Step[];
  /** Cambios sin publicar (lo que autoguarda el editor). null = lo publicado está al día. */
  draft: AutomationContent | null;
  activated_at: string | null;
  runs_count: number;
  last_run_at: string | null;
  errors_count: number;
  last_error: string | null;
  last_error_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface AutomationContent { triggers: Trigger[]; steps: Step[] }

/** Fila del listado (con la cuenta a la que pertenece). */
export interface AutomationSummary {
  id: string;
  user_id: string;
  account_name: string;
  is_own: boolean;
  name: string;
  status: AutomationStatus;
  triggers: Trigger[];
  has_draft: boolean;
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

const LIST_COLUMNS = "id, user_id, name, status, triggers, draft, runs_count, last_run_at, errors_count, last_error, last_error_at, updated_at";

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
        return ((data ?? []) as AutomationSummary[])
          .map((a) => ({ ...a, triggers: Array.isArray(a.triggers) ? a.triggers : [], is_own: a.user_id === accountId }));
      }
      const { data, error } = await supabase
        .from("crm_automations").select(LIST_COLUMNS).eq("user_id", accountId!).order("updated_at", { ascending: false });
      if (error) throw error;
      return ((data ?? []) as (Omit<AutomationSummary, "account_name" | "is_own" | "has_draft"> & { draft: unknown })[])
        .map(({ draft, ...a }) => ({
          ...a, triggers: Array.isArray(a.triggers) ? a.triggers : [], has_draft: draft != null,
          account_name: ctx?.account.name ?? "", is_own: true,
        }));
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
      return { ...a, triggers: Array.isArray(a.triggers) ? a.triggers : [], steps: Array.isArray(a.steps) ? a.steps : [] };
    },
  });

export const useCreateAutomation = () => {
  const qc = useQueryClient();
  const accountId = useAccountId();
  return useMutation({
    mutationFn: async (init: Partial<Pick<CrmAutomation, "name" | "triggers" | "steps">> = {}) => {
      const { data, error } = await supabase
        .from("crm_automations")
        .insert({ user_id: accountId!, name: init.name ?? "Nueva automatización", status: "draft",
                  triggers: init.triggers ?? [], steps: init.steps ?? [] })
        .select("*").single();
      if (error) throw error;
      return data as CrmAutomation;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["crm_automations"] }),
  });
};

/**
 * Guarda cambios de una automatización y refresca la caché. Función suelta (no hook) para que el autoguardado
 * del editor pueda terminar aunque el editor ya se haya cerrado.
 */
export async function saveAutomation(qc: QueryClient, id: string, patch: Partial<Omit<CrmAutomation, "id">>): Promise<CrmAutomation> {
  const { data, error } = await supabase.from("crm_automations").update(patch).eq("id", id).select("*").single();
  if (error) throw error;
  const a = data as CrmAutomation;
  const normalized = { ...a, triggers: Array.isArray(a.triggers) ? a.triggers : [], steps: Array.isArray(a.steps) ? a.steps : [] };
  qc.setQueryData(["crm_automation", id], normalized);
  qc.invalidateQueries({ queryKey: ["crm_automations"] });
  return normalized;
}

export const useUpdateAutomation = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, ...patch }: Partial<CrmAutomation> & { id: string }) => saveAutomation(qc, id, patch),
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
