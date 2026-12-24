// Estado de cuenta de horas y proyectos: resumen tipo factura y lista de trabajos.
// Se ve igual en el CRM (con filas editables) y en el link público (solo lectura).
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import {
  KIND_LABEL, dayLabel, duration, groupByMonth, lineAmount, money, summarizeWork, type WorkLine, type WorkRate,
} from "@/lib/workStatement";

const Line = ({ label, detail, value, missing }: { label: string; detail: string; value: string; missing?: boolean }) => (
  <li className="flex items-baseline justify-between gap-4 text-sm">
    <span className="min-w-0">
      <span className="[overflow-wrap:anywhere]">{label}</span>
      <span className="block text-xs text-muted-foreground tabular-nums">{detail}</span>
    </span>
    <span className={cn("shrink-0 tabular-nums", missing && "text-xs text-amber-700 dark:text-amber-400")}>{value}</span>
  </li>
);

const Group = ({ title, total, children }: { title: string; total: number; children: ReactNode }) => (
  <section className="border-t px-5 py-4">
    <h3 className="flex items-baseline justify-between gap-4 text-sm font-semibold">
      {title} <span className="tabular-nums">{money(total)}</span>
    </h3>
    <ul className="mt-3 space-y-3">{children}</ul>
  </section>
);

/** Resumen: total arriba (con la acción debajo) y de dónde sale, como en una factura. */
export const WorkSummary = ({ entries, rates, action, className }: {
  entries: WorkLine[]; rates: WorkRate[]; action?: ReactNode; className?: string;
}) => {
  const s = summarizeWork(entries, rates);
  return (
    <aside className={cn("rounded-2xl border bg-card", className)} aria-label="Resumen">
      <div className="p-5">
        <p className="text-sm text-muted-foreground">Total trabajado</p>
        <p className="mt-1 text-4xl font-bold tabular-nums tracking-tight" data-testid="work-total">{money(s.total)}</p>
        {action && <div className="mt-4">{action}</div>}
      </div>
      {s.hours.length > 0 && (
        <Group title={`Horas · ${duration(s.minutes)}`} total={s.hoursTotal}>
          {s.hours.map((g) => (
            <Line key={`${g.year}-${g.kind}`} label={`${KIND_LABEL[g.kind]} ${g.year}`} missing={g.rate === null}
              detail={g.rate === null ? duration(g.minutes) : `${duration(g.minutes)} × ${money(g.rate)}/h`}
              value={g.rate === null ? "Falta la tarifa" : money(g.total)} />
          ))}
        </Group>
      )}
      {s.projects.length > 0 && (
        <Group title={`Proyectos · ${s.projects.length}`} total={s.projectsTotal}>
          {s.projects.map((p, i) => (
            <Line key={i} label={p.job} detail={`${dayLabel(p.work_date)} ${p.work_date.slice(0, 4)}`} value={money(p.amount ?? 0)} />
          ))}
        </Group>
      )}
    </aside>
  );
};

/** Tabla de trabajos por mes. Con `onSelect`, cada fila abre su edición. */
export const WorkTable = <T extends WorkLine>({ entries, rates, onSelect }: {
  entries: T[]; rates: WorkRate[]; onSelect?: (entry: T) => void;
}) => (
  <table className="w-full text-sm">
    <thead className="sr-only sm:not-sr-only text-left text-xs text-muted-foreground">
      <tr>
        <th scope="col" className="w-20 pl-5 pr-2 pt-4 pb-1 font-medium">Fecha</th>
        <th scope="col" className="px-2 pt-4 pb-1 font-medium">Trabajo</th>
        <th scope="col" className="hidden sm:table-cell w-28 px-2 pt-4 pb-1 font-medium">Tipo</th>
        <th scope="col" className="hidden sm:table-cell w-28 px-2 pt-4 pb-1 font-medium text-right">Tiempo</th>
        <th scope="col" className="w-28 pl-2 pr-5 pt-4 pb-1 font-medium text-right">Monto</th>
      </tr>
    </thead>
    {groupByMonth(entries).map((m) => {
      const minutes = m.items.reduce((s, e) => s + (e.minutes ?? 0), 0);
      return (
        <tbody key={m.key} className="divide-y">
          <tr>
            <th scope="rowgroup" colSpan={5} className="px-5 pt-5 pb-2 text-left text-sm font-semibold">
              <span className="flex justify-between gap-3">
                <span className="first-letter:uppercase">{m.label}</span>
                {minutes > 0 && <span className="text-xs font-normal text-muted-foreground tabular-nums">{duration(minutes)}</span>}
              </span>
            </th>
          </tr>
          {m.items.map((e, i) => {
            const amount = lineAmount(e, rates);
            return (
              <tr key={i} onClick={onSelect && (() => onSelect(e))}
                className={cn("align-top", onSelect && "cursor-pointer hover:bg-secondary/40 transition-colors")}>
                <td className="pl-5 pr-2 py-3 whitespace-nowrap tabular-nums text-muted-foreground">{dayLabel(e.work_date)}</td>
                <td className="px-2 py-3 min-w-0">
                  {onSelect
                    ? <button type="button" className="text-left font-medium break-words" aria-label={`Editar ${e.job}, ${dayLabel(e.work_date)}`}>{e.job}</button>
                    : <span className="font-medium break-words">{e.job}</span>}
                  {e.description && <p className="text-xs text-muted-foreground whitespace-pre-line [overflow-wrap:anywhere]">{e.description}</p>}
                  <p className="sm:hidden mt-0.5 text-xs text-muted-foreground tabular-nums">
                    {KIND_LABEL[e.kind]}{e.minutes ? ` · ${duration(e.minutes)}` : ""}
                  </p>
                </td>
                <td className="hidden sm:table-cell px-2 py-3 whitespace-nowrap">{KIND_LABEL[e.kind]}</td>
                <td className="hidden sm:table-cell px-2 py-3 whitespace-nowrap text-right tabular-nums">{e.minutes ? duration(e.minutes) : "—"}</td>
                <td className="pl-2 pr-5 py-3 text-right tabular-nums font-medium">
                  {amount === null ? <span className="text-xs font-normal text-amber-700 dark:text-amber-400">Falta la tarifa</span> : money(amount)}
                </td>
              </tr>
            );
          })}
        </tbody>
      );
    })}
  </table>
);
