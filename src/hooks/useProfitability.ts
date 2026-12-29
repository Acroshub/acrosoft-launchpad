// Datos de la calculadora de rentabilidad: costos operativos y margen de cada venta.
// Las ventas en sí salen de useSales (el registro de Ventas).
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/lib/supabase";
import { useAccountId } from "./useAuth";
import { useFinanceAccess } from "./useFinanceAccess";
import type { MarginType, OperatingCost } from "@/lib/profitability";

export type OperatingCostRow = OperatingCost & { position: number; created_at: string };
export interface SaleMargin { sale_id: string; margin_type: MarginType; margin: number; note: string }

const COSTS = "crm_operating_costs";
const MARGINS = "crm_sale_margins";

// numeric llega como string desde PostgREST
const toCost = (r: Record<string, unknown>): OperatingCostRow => ({
  ...(r as unknown as OperatingCostRow),
  unit_cost: Number(r.unit_cost), units: Number(r.units),
});

// ─── Costos operativos ────────────────────────────────────────────────────────

export const useOperatingCosts = () => {
  const accountId = useAccountId();
  const { rentabilidad } = useFinanceAccess();
  return useQuery({
    queryKey: [COSTS, accountId],
    queryFn: async () => {
      const { data, error } = await supabase.from(COSTS).select("*").eq("user_id", accountId!)
        .order("position").order("created_at");
      if (error) throw error;
      return (data ?? []).map(toCost);
    },
    enabled: !!accountId && rentabilidad,
  });
};

/** Altas en curso: un cambio a una fila recién creada espera a que exista. */
const pendingInserts = new Map<string, Promise<unknown>>();
const whenInserted = (id: string) => pendingInserts.get(id) ?? Promise.resolve();

/** Alta, cambio y baja con la caché al día al instante (la tabla se edita celda a celda). */
export const useOperatingCostMutations = () => {
  const qc = useQueryClient();
  const accountId = useAccountId();
  const key = [COSTS, accountId];
  const patchCache = (fn: (rows: OperatingCostRow[]) => OperatingCostRow[]) =>
    qc.setQueryData<OperatingCostRow[]>(key, (old) => fn(old ?? []));
  const resync = () => qc.invalidateQueries({ queryKey: key });

  const create = useMutation({
    mutationFn: async (row: OperatingCostRow) => {
      patchCache((rows) => [...rows, row]);
      const insert = (async () => {
        const { error } = await supabase.from(COSTS).insert({ ...row, user_id: accountId });
        if (error) throw error;
      })();
      pendingInserts.set(row.id, insert.catch(() => {}));
      try { await insert; } finally { pendingInserts.delete(row.id); }
    },
    onError: resync,
  });
  const update = useMutation({
    mutationFn: async ({ id, ...patch }: Partial<OperatingCostRow> & { id: string }) => {
      patchCache((rows) => rows.map((r) => (r.id === id ? { ...r, ...patch } : r)));
      await whenInserted(id);
      const { error } = await supabase.from(COSTS).update(patch).eq("id", id);
      if (error) throw error;
    },
    onError: resync,
  });
  const remove = useMutation({
    mutationFn: async (id: string) => {
      patchCache((rows) => rows.filter((r) => r.id !== id));
      await whenInserted(id);
      const { error } = await supabase.from(COSTS).delete().eq("id", id);
      if (error) throw error;
    },
    onError: resync,
  });
  return { create, update, remove };
};

// ─── Margen de cada venta ─────────────────────────────────────────────────────

export const useSaleMargins = () => {
  const accountId = useAccountId();
  const { rentabilidad } = useFinanceAccess();
  return useQuery({
    queryKey: [MARGINS, accountId],
    queryFn: async () => {
      const { data, error } = await supabase.from(MARGINS).select("sale_id, margin_type, margin, note").eq("user_id", accountId!);
      if (error) throw error;
      return (data ?? []).map((r) => ({ ...r, margin: Number(r.margin) })) as SaleMargin[];
    },
    enabled: !!accountId && rentabilidad,
  });
};

/** Guarda (crea o cambia) el margen de una venta. */
export const useSaveSaleMargin = () => {
  const qc = useQueryClient();
  const accountId = useAccountId();
  const key = [MARGINS, accountId];
  return useMutation({
    mutationFn: async (m: SaleMargin) => {
      qc.setQueryData<SaleMargin[]>(key, (old = []) =>
        old.some((x) => x.sale_id === m.sale_id) ? old.map((x) => (x.sale_id === m.sale_id ? m : x)) : [...old, m]);
      const { error } = await supabase.from(MARGINS)
        .upsert({ ...m, user_id: accountId, updated_at: new Date().toISOString() }, { onConflict: "sale_id" });
      if (error) throw error;
    },
    onError: () => qc.invalidateQueries({ queryKey: key }),
  });
};

/** Quita el margen guardado: la venta vuelve a contar al 100 %. */
export const useResetSaleMargin = () => {
  const qc = useQueryClient();
  const accountId = useAccountId();
  const key = [MARGINS, accountId];
  return useMutation({
    mutationFn: async (saleId: string) => {
      qc.setQueryData<SaleMargin[]>(key, (old = []) => old.filter((x) => x.sale_id !== saleId));
      const { error } = await supabase.from(MARGINS).delete().eq("sale_id", saleId);
      if (error) throw error;
    },
    onError: () => qc.invalidateQueries({ queryKey: key }),
  });
};
