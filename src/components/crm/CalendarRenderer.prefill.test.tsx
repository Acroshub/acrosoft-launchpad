import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// Calendario simulado: la misma forma que devuelve crm-calendar-book (get_config). El formulario vinculado es el del calendario del admin de
// Acrosoft (Nombre y Apellido, Correo electrónico, WhatsApp) MÁS un campo extra obligatorio ("Empresa") para comprobar que, en modo
// «solo WhatsApp», lo que sobra no se pide.
const TZ = Intl.DateTimeFormat().resolvedOptions().timeZone;
const day = { open: true, slots: [{ from: "6:00 AM", to: "10:00 PM" }] };
const CALENDAR_ID = "24dab059-b724-4a13-b900-c2d73fc4438f";
const FORM_FIELDS = [
  { id: "field_name", type: "text", label: "Nombre y Apellido", required: true },
  { id: "field_email", type: "email", label: "Correo electrónico", required: true },
  { id: "extra_company", type: "text", label: "Empresa", required: true },
  { id: "f-1788373522211", type: "phone", label: "WhatsApp", required: true, placeholder: "" },
];
const CONFIG = {
  calendar: {
    id: CALENDAR_ID, name: "Selecciona el día y la hora", description: null, duration_min: 30, buffer_min: 0, min_advance_hours: 0, max_future_days: 60,
    timezone: TZ, language: "es", linked_form_id: "form-1", facebook_pixel_id: null, slug: null,
    availability: { Dom: day, Lun: day, Mar: day, "Mié": day, Jue: day, Vie: day, "Sáb": day },
  },
  profile: null,
  blockedSlots: [],
  formFields: FORM_FIELDS,
};

vi.mock("@/hooks/useCrmData", () => ({
  usePublicCalendar: () => ({ data: CONFIG, isLoading: false }),
  usePublicAppointments: () => ({ data: [], isLoading: false }),
}));

import CalendarRenderer from "./CalendarRenderer";

const fetchMock = vi.fn();

beforeEach(() => {
  // Solo se simula la fecha: así «mañana» siempre cae dentro del mes que se muestra.
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(2026, 10, 10, 8, 0, 0)); // martes 10 de noviembre de 2026, 8:00
  fetchMock.mockReset();
  fetchMock.mockImplementation(() => Promise.resolve({ ok: true, json: () => Promise.resolve({ success: true }) }));
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

/** Elige mañana (11) y el primer horario, y avanza al formulario. */
async function goToForm() {
  fireEvent.click(screen.getAllByRole("button", { name: "11" })[0]);
  const slot = (await screen.findAllByRole("button", { name: /\d{1,2}:\d{2}/ }))[0];
  fireEvent.click(slot);
  fireEvent.click(screen.getAllByRole("button", { name: /continuar con/i })[0]);
  await screen.findByText(/tus datos/i);
}

const bookingBody = () => JSON.parse(fetchMock.mock.calls.find((c) => String(c[0]).includes("crm-calendar-book"))?.[1].body);

describe("CalendarRenderer — resumen de la cita y zona horaria", () => {
  it("el resumen del formulario muestra solo fecha y hora, sin la duración", async () => {
    const { container } = render(<CalendarRenderer calendarId={CALENDAR_ID} lang="es" />);
    await goToForm();
    const summary = screen.getByText("Tu fecha y hora son:").parentElement as HTMLElement;
    expect(summary.textContent).not.toMatch(/\bmin\b/);
    expect(container.textContent).not.toMatch(/30 min/);
    expect(summary.textContent).toMatch(/\d{1,2}:\d{2}/);
  });

  it("la zona horaria se ve completa pero discreta (texto chico bajo el calendario) y su selector real mantiene 16px para que iOS no haga zoom", () => {
    const { container } = render(<CalendarRenderer calendarId={CALENDAR_ID} lang="es" />);
    const tz = [...container.querySelectorAll("select")].find((el) => /^America\//.test(el.value)) as HTMLSelectElement;
    expect(tz).toBeTruthy();
    expect(tz.className).toMatch(/text-base/);
    expect(tz.className).not.toMatch(/md:text-/);
    const label = tz.closest("label") as HTMLElement;
    expect(label.textContent).toContain(tz.value.replace(/_/g, " "));
    expect(label.className).toMatch(/text-\[11px\]/);
    // Va justo bajo «Elige una fecha» y antes de los días (no en el encabezado de arriba).
    const step = screen.getByText("Elige una fecha");
    const grid = screen.getByRole("button", { name: "30" }).parentElement as HTMLElement;
    expect(step.compareDocumentPosition(label) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(label.compareDocumentPosition(grid) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("al abrir resalta la primera fecha con lugar como si estuviera apretada, pero sin elegirla: no abre horarios hasta que la tocan", () => {
    render(<CalendarRenderer calendarId={CALENDAR_ID} lang="es" />);
    const ten = screen.getAllByRole("button", { name: "10" })[0];
    expect(ten.className).toMatch(/text-white/);
    expect(screen.getAllByRole("button", { name: "11" })[0].className).not.toMatch(/text-white/);
    expect(screen.queryAllByRole("button", { name: /\d{1,2}:\d{2}/ })).toHaveLength(0);
    // Al tocarla sí se elige: aparecen sus horarios.
    fireEvent.click(ten);
    expect(screen.getAllByRole("button", { name: /\d{1,2}:\d{2}/ }).length).toBeGreaterThan(0);
  });

  it("al elegir otra fecha se apaga el resaltado de la sugerida", () => {
    render(<CalendarRenderer calendarId={CALENDAR_ID} lang="es" />);
    fireEvent.click(screen.getAllByRole("button", { name: "12" })[0]);
    expect(screen.getAllByRole("button", { name: "12" })[0].className).toMatch(/text-white/);
    expect(screen.getAllByRole("button", { name: "10" })[0].className).not.toMatch(/text-white/);
  });

  it("si hoy ya no hay horarios, marca la siguiente fecha libre (incluso en otro mes)", () => {
    vi.setSystemTime(new Date(2026, 10, 30, 23, 0, 0)); // 30 nov, 23:00: ya no queda horario hoy (hasta 10 PM)
    render(<CalendarRenderer calendarId={CALENDAR_ID} lang="es" />);
    // Mañana (1 dic) es la primera libre: el calendario salta solo a diciembre con el 1 resaltado.
    expect(screen.getByText("Diciembre 2026")).toBeTruthy();
    expect(screen.getAllByRole("button", { name: "1" })[0].className).toMatch(/text-white/);
  });

  it("las flechas de mes solo se activan si en ese otro mes hay fechas reservables", () => {
    render(<CalendarRenderer calendarId={CALENDAR_ID} lang="es" />);
    const prev = screen.getByRole("button", { name: "Mes anterior" }) as HTMLButtonElement;
    const next = screen.getByRole("button", { name: "Mes siguiente" }) as HTMLButtonElement;
    // Noviembre es el primer mes (no hay nada antes) y quedan diciembre y enero por delante (60 días).
    expect(prev.disabled).toBe(true);
    expect(next.disabled).toBe(false);
    fireEvent.click(next); // diciembre
    expect(prev.disabled).toBe(false);
    expect(next.disabled).toBe(false);
    fireEvent.click(next); // enero: último mes con fechas (hasta el 9)
    expect(screen.getByText("Enero 2027")).toBeTruthy();
    expect(next.disabled).toBe(true);
    expect(prev.disabled).toBe(false);
  });

  it("si todas las fechas reservables caen en el mes que se ve, las dos flechas quedan desactivadas", () => {
    const saved = CONFIG.calendar.max_future_days;
    CONFIG.calendar.max_future_days = 5; // del 10 al 15 de noviembre
    try {
      render(<CalendarRenderer calendarId={CALENDAR_ID} lang="es" />);
      expect((screen.getByRole("button", { name: "Mes anterior" }) as HTMLButtonElement).disabled).toBe(true);
      expect((screen.getByRole("button", { name: "Mes siguiente" }) as HTMLButtonElement).disabled).toBe(true);
    } finally {
      CONFIG.calendar.max_future_days = saved;
    }
  });
});

describe("CalendarRenderer — punto en el día de hoy", () => {
  // Los colores en línea se normalizan al leerlos: se comparan contra un elemento al que se le pone el mismo hex.
  const rgb = (hex: string) => {
    const el = document.createElement("div");
    el.style.backgroundColor = hex;
    return el.style.backgroundColor;
  };
  const dots = () => screen.queryAllByTestId("today-dot");

  it("hoy se ve igual que cualquier otro día con lugar: lo único distinto es el punto, del color del calendario", () => {
    render(<CalendarRenderer calendarId={CALENDAR_ID} lang="es" />);
    fireEvent.click(screen.getAllByRole("button", { name: "12" })[0]); // se aparta la fecha marcada de hoy
    const today = screen.getAllByRole("button", { name: "10" })[0];
    const other = screen.getAllByRole("button", { name: "13" })[0];
    expect(today.getAttribute("aria-current")).toBe("date");
    expect(other.getAttribute("aria-current")).toBeNull();
    // Mismo fondo, mismo texto y mismo peso: sin aro, sin negrita y sin color propio.
    expect(today.className).toBe(other.className);
    expect(today.getAttribute("style")).toBe(other.getAttribute("style"));
    expect(today.getAttribute("style")).not.toMatch(/box-shadow/);
    expect(today.className).not.toMatch(/font-bold/);
    // Un solo punto en todo el calendario, dentro de hoy y con el color primario del calendario (por defecto #1877F2).
    expect(dots()).toHaveLength(1);
    expect(today.contains(dots()[0])).toBe(true);
    expect((dots()[0] as HTMLElement).style.backgroundColor).toBe(rgb("#1877F2"));
  });

  it("si hoy es la fecha marcada al abrir, el punto va en blanco sobre el relleno", () => {
    render(<CalendarRenderer calendarId={CALENDAR_ID} lang="es" />);
    const today = screen.getAllByRole("button", { name: "10" })[0];
    expect(today.className).toMatch(/text-white/);
    expect(dots()).toHaveLength(1);
    expect((dots()[0] as HTMLElement).style.backgroundColor).toBe(rgb("#FFFFFF"));
  });

  it("si hoy ya no tiene horarios, sigue cerrado pero con el punto gris apagado para saber cuál es hoy", () => {
    vi.setSystemTime(new Date(2026, 10, 10, 23, 0, 0)); // 10 nov, 23:00: ya no queda horario hoy (hasta 10 PM)
    render(<CalendarRenderer calendarId={CALENDAR_ID} lang="es" />);
    const today = screen.getAllByRole("button", { name: "10" })[0] as HTMLButtonElement;
    expect(today.disabled).toBe(true);
    expect(today.className).toMatch(/text-gray-200/);
    expect(today.getAttribute("style")).toBeNull();
    expect(today.getAttribute("aria-current")).toBe("date");
    expect(dots()).toHaveLength(1);
    expect(today.contains(dots()[0])).toBe(true);
    expect((dots()[0] as HTMLElement).style.backgroundColor).toBe(rgb("#D1D5DB"));
  });

  it("el punto solo está en el mes de hoy: al pasar a otro mes no aparece", () => {
    render(<CalendarRenderer calendarId={CALENDAR_ID} lang="es" />);
    expect(dots()).toHaveLength(1);
    fireEvent.click(screen.getByRole("button", { name: "Mes siguiente" }));
    expect(screen.getByText("Diciembre 2026")).toBeTruthy();
    expect(dots()).toHaveLength(0);
  });
});
