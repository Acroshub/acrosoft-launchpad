// Estado de cuenta de horas y proyectos: resumen con desglose y tabla de trabajos.
// Se ve igual en el CRM (con filas editables) y en el link público (solo lectura).
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import {
  KIND_LABEL, dayLabel, duration, groupByMonth, lineAmount, money, summarizeWork, type WorkLine, type WorkRate,
} from "@/lib/workStatement";

const Row = ({ label, detail, value, muted }: { label: string; detail?: string; value: string; muted?: boolean }) => (
  <li className="flex items-baseline justify-between gap-4 py-2 text-sm">
    <span className="min-w-0">
      <span className="font-medium break-words">{label}</span>
      {detail && <span className="block text-xs text-muted-foreground tabular-nums">{detail}</span>}
    </span>
    <span className={cn("shrink-0 tabular-nums", muted ? "text-xs text-amber-700 dark:text-amber-400" : "font-medium")}>{value}</span>
  </li>
);

const Block = ({ title, hint, total, children }: { title: string; hint: string; total: number; children: ReactNode }) => (
  <section className="rounded-2xl border bg-card p-5">
    <div className="flex items-baseline justify-between gap-3">
      <h2 className="text-sm font-semibold">{title}</h2>
      <p className="text-lg font-bold tabular-nums tracking-tight">{money(total)}</p>
    </div>
    <p className="text-xs text-muted-foreground tabular-nums">{hint}</p>
    <ul className="mt-3 divide-y border-t">{children}</ul>
  </section>
);

const Empty = () => <li className="py-3 text-sm text-muted-foreground">Sin registros</li>;

/** Total arriba; debajo, horas (por tipo y año) y proyectos (uno por uno). */
export const WorkSummary = ({ entries, rates, action }: { entries: WorkLine[]; rates: WorkRate[]; action?: ReactNode }) => {
  const s = summarizeWork(entries, rates);
  return (
    <div className="space-y-3">
      <section className="rounded-2xl border bg-card p-5 sm:p-6 flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-sm text-muted-foreground">Total a pagar</p>
          <p className="mt-1 text-4xl font-bold tabular-nums tracking-tight" data-testid="work-total">{money(s.total)}</p>
        </div>
        {action}
      </section>
      <div className="grid gap-3 md:grid-cols-2 md:items-start">
        <Block title="Horas" hint={`${duration(s.minutes)} en total`} total={s.hoursTotal}>
          {s.hours.length === 0 ? <Empty /> : s.hours.map((g) => (
            <Row key={`${g.year}-${g.kind}`} label={`${KIND_LABEL[g.kind]} ${g.year}`} muted={g.rate === null}
              detail={g.rate === null ? duration(g.minutes) : `${duration(g.minutes)} × ${money(g.rate)}/h`}
              value={g.rate === null ? "Falta la tarifa" : money(g.total)} />
          ))}
        </Block>
        <Block title="Proyectos" total={s.projectsTotal}
          hint={`${s.projects.length} ${s.projects.length === 1 ? "proyecto" : "proyectos"}`}>
          {s.projects.length === 0 ? <Empty /> : s.projects.map((p, i) => (
            <Row key={i} label={p.job} detail={dayLabel(p.work_date) + ` ${p.work_date.slice(0, 4)}`} value={money(p.amount ?? 0)} />
          ))}
        </Block>
      </div>
    </div>
  );
};

/** Tabla de trabajos por mes. Con `onSelect`, cada fila abre su edición. */
export const WorkTable = <T extends WorkLine>({ entries, rates, onSelect }: {
  entries: T[]; rates: WorkRate[]; onSelect?: (entry: T) => void;
}) => (
  <table className="w-full text-sm">
    <thead className="text-left text-xs text-muted-foreground">
      <tr className="border-b">
        <th scope="col" className="w-20 pl-5 pr-2 py-2.5 font-medium">Fecha</th>
        <th scope="col" className="px-2 py-2.5 font-medium">Trabajo</th>
        <th scope="col" className="hidden sm:table-cell w-32 px-2 py-2.5 font-medium">Tipo</th>
        <th scope="col" className="hidden sm:table-cell w-28 px-2 py-2.5 font-medium text-right">Tiempo</th>
        <th scope="col" className="w-28 pl-2 pr-5 py-2.5 font-medium text-right">Monto</th>
      </tr>
    </thead>
    {groupByMonth(entries).map((m) => {
      const minutes = m.items.reduce((s, e) => s + (e.minutes ?? 0), 0);
      return (
        <tbody key={m.key} className="divide-y border-b last:border-b-0">
          <tr className="bg-secondary/40">
            <th scope="rowgroup" colSpan={5} className="px-5 py-2 text-left text-xs font-semibold">
              <span className="flex justify-between gap-3">
                <span className="first-letter:uppercase">{m.label}</span>
                {minutes > 0 && <span className="font-medium text-muted-foreground tabular-nums">{duration(minutes)}</span>}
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
                <td className="hidden sm:table-cell px-2 py-3 whitespace-nowrap text-muted-foreground">{KIND_LABEL[e.kind]}</td>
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
