import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import CrmOverview from "./CrmOverview";
import { todayIso } from "@/lib/serviceTime";

const shift = (days: number) => { const d = new Date(); d.setDate(d.getDate() + days); return todayIso(d); };
const appt = (id: string, date: string, p = {}) => ({ id, contact_id: "c1", date, hour: 10, minute: 0, status: "confirmed", service: null, ...p });

let appointments: ReturnType<typeof appt>[] = [];

vi.mock("@/hooks/useCrmData", () => ({
  useContacts: () => ({ data: [{ id: "c1", name: "Ana Ruiz" }] }),
  useAppointments: () => ({ data: appointments }),
  useBusinessProfile: () => ({ data: null }),
  useUpsertBusinessProfile: () => ({ mutate: vi.fn() }),
  useAdminAlerts: () => ({ data: [] }),
  useResolveAdminAlert: () => ({ mutate: vi.fn() }),
}));
vi.mock("@/hooks/accountContext", () => ({ useAccount: () => null }));
vi.mock("@/components/crm/OnboardingWizard", () => ({ default: () => null }));
vi.mock("@/components/crm/PendingRemindersCard", () => ({ default: () => <div>pendientes</div> }));
vi.mock("@/components/crm/ServiceTimeCard", () => ({ default: ({ className }: { className?: string }) => <section className={className}>Tiempo de servicio</section> }));

afterEach(cleanup);

describe("Inicio: citas", () => {
  it("una subcuenta ve TODAS las citas futuras, también las de dentro de meses", () => {
    appointments = [appt("1", shift(1)), appt("2", shift(10)), appt("3", shift(75), { service: "Poda" }), appt("4", shift(-2))];
    render(<CrmOverview />);
    expect(screen.getByText("Próximas")).toBeTruthy();
    expect(screen.getAllByText("Ana Ruiz")).toHaveLength(3); // las 3 futuras; la pasada no
    expect(screen.getByText(/· Poda/)).toBeTruthy();
    expect(screen.queryByText("Esta semana")).toBeNull();
    expect(screen.queryByText("Tiempo de servicio")).toBeNull(); // eso es solo del superadmin
  });

  it("las canceladas no cuentan", () => {
    appointments = [appt("1", shift(20), { status: "cancelled" })];
    render(<CrmOverview />);
    expect(screen.getByText("Sin citas programadas")).toBeTruthy();
  });

  it("el superadmin sigue viendo hoy y el resto de la semana", () => {
    appointments = [appt("1", shift(0)), appt("2", shift(75))];
    render(<CrmOverview isSuperAdmin />);
    expect(screen.getByText("Esta semana")).toBeTruthy();
    expect(screen.getAllByText("Ana Ruiz")).toHaveLength(1); // solo la de hoy: la de 75 días no entra en «esta semana»
  });

  it("en PC Tiempo de servicio va dentro de la columna de Citas, encima, y no a todo el ancho", () => {
    appointments = [];
    render(<CrmOverview isSuperAdmin />);
    const service = screen.getByText("Tiempo de servicio");
    const column = service.parentElement!;
    // Misma columna que Citas, y la tarjeta va antes
    expect(column.contains(screen.getByText("Citas"))).toBe(true);
    expect(column.firstElementChild).toBe(service);
    expect(column.className).toContain("lg:flex-col");
    // Y esa columna es una de las dos del grid (con Pendientes), no un bloque suelto a todo el ancho
    expect(column.parentElement!.className).toContain("lg:grid-cols-2");
    expect(column.parentElement!.contains(screen.getByText("pendientes"))).toBe(true);
  });

  it("en celular la tarjeta de servicio va primero", () => {
    appointments = [];
    render(<CrmOverview isSuperAdmin />);
    expect(screen.getByText("Tiempo de servicio").className).toContain("order-first");
  });
});
