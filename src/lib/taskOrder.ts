import type { CrmTask } from "@/lib/supabase";

/** sessionStorage: tablero que abre Tareas al entrar (lo usa la tarjeta del Inicio). */
export const OPEN_BOARD_KEY = "crm_open_task_board";

export type TaskMove = { id: string; stage: string; position: number };

/**
 * Qué filas hay que guardar tras soltar una tarjeta.
 *
 * `ids` es el orden final de la columna de destino y `movedId` la tarjeta soltada. Lo normal es
 * que solo cambie esa tarjeta, con una posición entre sus vecinas; solo si no cabe un entero entre
 * ellas se renumera la columna (0, 10, 20…).
 */
export function planTaskMoves(
  stage: string,
  ids: string[],
  movedId: string,
  tasks: Map<string, Pick<CrmTask, "id" | "stage" | "position">>,
): TaskMove[] {
  const moved = tasks.get(movedId);
  const idx = ids.indexOf(movedId);
  if (!moved || idx < 0) return [];

  const before = idx > 0 ? tasks.get(ids[idx - 1])?.position ?? 0 : null;
  const after = idx < ids.length - 1 ? tasks.get(ids[idx + 1])?.position ?? 0 : null;

  let position: number | null;
  if (before == null && after == null) position = 0;
  else if (before == null) position = after! - 10;
  else if (after == null) position = before + 10;
  else {
    position = Math.floor((before + after) / 2);
    if (!(position > before && position < after)) position = null;
  }

  if (position != null) {
    return moved.stage !== stage || moved.position !== position ? [{ id: movedId, stage, position }] : [];
  }

  const moves: TaskMove[] = [];
  ids.forEach((id, i) => {
    const t = tasks.get(id);
    if (t && (t.stage !== stage || t.position !== i * 10)) moves.push({ id, stage, position: i * 10 });
  });
  return moves;
}
