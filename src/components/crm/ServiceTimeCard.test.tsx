import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import ServiceTimeCard from "./ServiceTimeCard";
import { addMonthsIso, todayIso } from "@/lib/serviceTime";
import { colorFor } from "@/lib/accountColor";

let access: { contact_id: string; status: string; service_starts_at: string | null; service_ends_at: string | null }[] = [];
const adAccounts: Record<string, { id: string; platform: string; url: string }[]> = {
  a: [
    { id: "1", platform: "facebook", url: "https://www.facebook.com/adsmanager?act=123" },
    { id: "2", platform: "google", url: "https://ads.google.com/aw/overview?ocid=9" },
  ],
};
const contacts = [
  { id: "a", name: "Fermín Pérez", company: "Yobani" }, { id: "b", name: "Pedro Chavez", company: null }, { id: "c", name: "Sin fin", company: null }, { id: "d", name: "Vencido SA", company: null },
];
// Cuentas de los clientes (lo que ya conoce el selector de cuentas): a y b tienen; c y d aún no
const clientAccounts = [
  { contact_id: "a", client_user_id: "user-a", deleted_at: null },
  { contact_id: "b", client_user_id: "user-b", deleted_at: null },
];
const switcherAccounts = [
  { id: "user-a", name: "Geo tree service" }, { id: "user-b", name: "GH tree services" },
];

let optimizations: { id: string; contact_id: string; done_on: string; follow_up_days: number[] }[] = [];
const register = vi.fn(() => Promise.resolve());
const removeOptimization = vi.fn(() => Promise.resolve());

vi.mock("@/hooks/useCrmData", () => ({
  useOptimizations: () => ({ data: optimizations, isLoading: false, isError: false }),
  useRegisterOptimization: () => ({ mutateAsync: register, isPending: false }),
  useDeleteOptimization: () => ({ mutateAsync: removeOptimization, isPending: false }),
  useContactAdAccounts: (id: string) => ({ data: adAccounts[id] ?? [], isLoading: false, isError: false }),
  useSaasServiceTimes: () => ({ data: access }),
  useContacts: () => ({ data: contacts }),
  useClientAccounts: () => ({ data: clientAccounts }),
}));
vi.mock("@/hooks/accountContext", () => ({ useAccount: () => ({ accounts: switcherAccounts }) }));

const hexToRgb = (hex: string) => { const n = parseInt(hex.slice(1), 16); return `rgb(${n >> 16}, ${(n >> 8) & 255}, ${n & 255})`; };

const today = todayIso();
const shift = (days: number) => { const d = new Date(`${today}T00:00:00`); d.setDate(d.getDate() + days); return todayIso(d); };

beforeEach(() => { access = []; optimizations = []; register.mockClear(); removeOptimization.mockClear(); });
globalThis.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} } as typeof ResizeObserver;
afterEach(cleanup);

describe("ServiceTimeCard (Tiempo de servicio)", () => {
  it("sin clientes SaaS no muestra nada", () => {
    const { container } = render(<ServiceTimeCard />);
    expect(container.textContent).toBe("");
  });

  it("muestra cuánto queda y una barra que baja con el tiempo", () => {
    access = [{ contact_id: "a", status: "active", service_starts_at: shift(-30), service_ends_at: shift(30) }];
    render(<ServiceTimeCard />);
    expect(screen.getByText("Geo tree service")).toBeTruthy();
    expect(screen.getByText("Quedan 30 días")).toBeTruthy();
    expect(screen.getByRole("progressbar", { name: /Geo tree service/ }).getAttribute("aria-valuenow")).toBe("50");
  });

  it("ordena por lo que vence antes y deja al final a los que no tienen duración", () => {
    access = [
      { contact_id: "c", status: "active", service_starts_at: shift(-5), service_ends_at: null },
      { contact_id: "b", status: "active", service_starts_at: shift(-60), service_ends_at: shift(90) },
      { contact_id: "a", status: "active", service_starts_at: shift(-20), service_ends_at: shift(10) },
      { contact_id: "d", status: "active", service_starts_at: shift(-90), service_ends_at: shift(-2) },
    ];
    render(<ServiceTimeCard />);
    const names = screen.getAllByRole("button").map((b) => b.textContent ?? "");
    expect(names.map((t) => ["Vencido SA", "Geo tree service", "GH tree services", "Sin fin"].find((n) => t.includes(n)))).toEqual(["Vencido SA", "Geo tree service", "GH tree services", "Sin fin"]);
    expect(screen.getByText("Venció hace 2 días")).toBeTruthy();
    expect(screen.getByText("Sin duración")).toBeTruthy();
    // Sin fecha de fin no hay barra
    expect(screen.queryByRole("progressbar", { name: /Sin fin/ })).toBeNull();
  });

  it("muestra desde cuándo y hasta cuándo, con los meses si son exactos", () => {
    access = [{ contact_id: "a", status: "active", service_starts_at: today, service_ends_at: addMonthsIso(today, 3) }];
    render(<ServiceTimeCard />);
    expect(screen.getByText(/→.*· 3 meses/)).toBeTruthy();
  });

  it("al tocar un cliente se despliegan sus Ad Accounts y el botón para abrir su ficha", () => {
    access = [{ contact_id: "a", status: "active", service_starts_at: shift(-1), service_ends_at: shift(20) }];
    const onOpen = vi.fn();
    render(<ServiceTimeCard onOpenContact={onOpen} />);
    const row = screen.getByRole("button", { name: /Geo tree service/ });
    fireEvent.click(row);
    expect(onOpen).not.toHaveBeenCalled();
    expect(screen.getAllByRole("link").map((l) => l.getAttribute("href"))).toEqual(adAccounts.a.map((x) => x.url));
    fireEvent.click(screen.getByRole("button", { name: "Abrir Contacto" }));
    expect(onOpen).toHaveBeenCalledWith("a");
    fireEvent.click(row);
    expect(screen.queryByRole("button", { name: "Abrir Contacto" })).toBeNull();
  });

  it("solo hay un cliente abierto a la vez, y sin cuentas lo dice", () => {
    access = [
      { contact_id: "a", status: "active", service_starts_at: null, service_ends_at: null },
      { contact_id: "b", status: "active", service_starts_at: null, service_ends_at: null },
    ];
    render(<ServiceTimeCard onOpenContact={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: /Geo tree service/ }));
    fireEvent.click(screen.getByRole("button", { name: /GH tree services/ }));
    expect(screen.getAllByRole("button", { name: "Abrir Contacto" })).toHaveLength(1);
    expect(screen.queryByRole("link")).toBeNull();
    expect(screen.getByText("Sin Ad Accounts")).toBeTruthy();
  });

  it("muestra el nombre del negocio (el del selector de cuentas) y debajo el del cliente", () => {
    access = [{ contact_id: "a", status: "active", service_starts_at: shift(-1), service_ends_at: shift(20) }];
    render(<ServiceTimeCard />);
    expect(screen.getByText("Geo tree service")).toBeTruthy();
    expect(screen.getByText("Fermín Pérez")).toBeTruthy();
    expect(screen.queryByText("Yobani")).toBeNull(); // con cuenta manda el nombre de la cuenta, no la empresa de la ficha
  });

  it("el icono es la inicial del negocio con el mismo color que en el selector de cuentas", () => {
    access = [{ contact_id: "a", status: "active", service_starts_at: shift(-1), service_ends_at: shift(20) }];
    render(<ServiceTimeCard />);
    const icon = screen.getByText("G");
    expect(icon.getAttribute("style")).toContain(hexToRgb(colorFor("user-a")));
  });

  it("sin cuenta todavía usa la empresa de la ficha, o su nombre, y el color del contacto", () => {
    access = [{ contact_id: "c", status: "active", service_starts_at: null, service_ends_at: null }];
    render(<ServiceTimeCard />);
    expect(screen.getByText("Sin fin")).toBeTruthy();
    expect(screen.queryAllByText("Sin fin")).toHaveLength(1); // no repite el nombre como «cliente»
  });

  it("un cliente SaaS sin ninguna fecha sale como «Sin duración», sin barra ni fechas", () => {
    access = [{ contact_id: "c", status: "active", service_starts_at: null, service_ends_at: null }];
    render(<ServiceTimeCard />);
    expect(screen.getByText("Sin fin")).toBeTruthy();
    expect(screen.getByText("Sin duración")).toBeTruthy();
    expect(screen.queryByRole("progressbar")).toBeNull();
  });

  it("los pausados no cuentan como activos: van en una lista cerrada que se abre al tocarla", () => {
    access = [
      { contact_id: "a", status: "active", service_starts_at: shift(-1), service_ends_at: shift(20) },
      { contact_id: "b", status: "suspended", service_starts_at: shift(-5), service_ends_at: shift(10) },
    ];
    const onOpen = vi.fn();
    render(<ServiceTimeCard onOpenContact={onOpen} />);
    expect(screen.queryByText("GH tree services")).toBeNull();
    expect(screen.getByText("1")).toBeTruthy(); // el contador del título solo cuenta activos
    fireEvent.click(screen.getByRole("button", { name: "Pausados (1)" }));
    expect(screen.queryByRole("progressbar", { name: /GH tree services/ })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /GH tree services/ }));
    fireEvent.click(screen.getByRole("button", { name: "Abrir Contacto" }));
    expect(onOpen).toHaveBeenCalledWith("b");
  });

  it("sin pausados no aparece la lista", () => {
    access = [{ contact_id: "a", status: "active", service_starts_at: null, service_ends_at: null }];
    render(<ServiceTimeCard />);
    expect(screen.queryByRole("button", { name: /Pausados/ })).toBeNull();
  });

  it("muestra la última y la siguiente optimización, y avisa en el renglón cuando toca", () => {
    access = [{ contact_id: "a", status: "active", service_starts_at: null, service_ends_at: null }];
    optimizations = [{ id: "o", contact_id: "a", done_on: shift(-3), follow_up_days: [3, 7] }];
    render(<ServiceTimeCard />);
    expect(screen.getByText("Toca optimizar hoy")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /Geo tree service/ }));
    expect(screen.getByText("Revisar hoy")).toBeTruthy();
    expect(screen.getByRole("list", { name: "Revisiones" }).children).toHaveLength(3); // hecha, 3 y 7 días
  });

  it("registra la optimización con recordatorios a 3 y 7 días", () => {
    access = [{ contact_id: "a", status: "active", service_starts_at: null, service_ends_at: null }];
    render(<ServiceTimeCard />);
    fireEvent.click(screen.getByRole("button", { name: /Geo tree service/ }));
    fireEvent.click(screen.getByRole("button", { name: "Registrar Día de Optimización" }));
    fireEvent.click(screen.getByRole("switch", { name: "Recordarme en 3 días" }));
    fireEvent.click(screen.getByRole("switch", { name: "Recordarme en 7 días" }));
    fireEvent.click(screen.getByRole("button", { name: "Guardar" }));
    expect(register).toHaveBeenCalledWith(expect.objectContaining({
      contact_id: "a", done_on: today, days: [3, 7],
      reminders: [3, 7].map((n) => expect.objectContaining({ remind_at: new Date(`${shift(n)}T09:00:00`).toISOString() })),
    }));
  });

  it("borrar una optimización exige confirmar en una ventana aparte", () => {
    access = [{ contact_id: "a", status: "active", service_starts_at: null, service_ends_at: null }];
    optimizations = [{ id: "o", contact_id: "a", done_on: today, follow_up_days: [] }];
    render(<ServiceTimeCard />);
    fireEvent.click(screen.getByRole("button", { name: /Geo tree service/ }));
    const trash = screen.getByRole("button", { name: "Borrar última optimización" });
    fireEvent.click(trash);
    fireEvent.click(trash);
    expect(removeOptimization).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Cancelar" }));
    expect(removeOptimization).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Borrar última optimización" }));
    const confirm = screen.getByRole("button", { name: "Eliminar definitivamente" });
    expect(confirm).toHaveProperty("disabled", true);
    fireEvent.change(screen.getByPlaceholderText("ELIMINAR"), { target: { value: "ELIMINAR" } });
    fireEvent.click(confirm);
    expect(removeOptimization).toHaveBeenCalledWith({ id: "o" });
  });

  it("ignora accesos de contactos que ya no existen", () => {
    access = [{ contact_id: "zzz", status: "active", service_starts_at: shift(-1), service_ends_at: shift(20) }];
    const { container } = render(<ServiceTimeCard />);
    expect(container.textContent).toBe("");
  });
});
