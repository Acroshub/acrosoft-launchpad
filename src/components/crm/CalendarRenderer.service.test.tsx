import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// Calendario simulado: la misma forma que devuelve crm-calendar-book (get_config).
const TZ = Intl.DateTimeFormat().resolvedOptions().timeZone;
const day = { open: true, slots: [{ from: "6:00 AM", to: "10:00 PM" }] };
const CALENDAR_ID = "24dab059-b724-4a13-b900-c2d73fc4438f";
const FORM_FIELDS = [
  { id: "field_name", type: "text", label: "Nombre y Apellido", required: true },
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

describe("CalendarRenderer — servicio de la landing", () => {
  const book = async (service?: string) => {
    const { container } = render(<CalendarRenderer calendarId={CALENDAR_ID} lang="es" service={service} />);
    await goToForm();
    if (service) expect(container.textContent).not.toContain(service); // quien reserva no lo ve
    fireEvent.change(container.querySelector('input[type="text"]') as HTMLInputElement, { target: { value: "Ana Pérez" } });
    fireEvent.change(container.querySelector('input[type="tel"]') as HTMLInputElement, { target: { value: "6145550142" } });
    const terms = container.querySelector('input[type="checkbox"]');
    if (terms) fireEvent.click(terms);
    fireEvent.click(screen.getByRole("button", { name: /confirmar/i }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    return bookingBody().booking_meta;
  };

  it("manda «Servicio: Pisos» y la etiqueta «pisos» con la reserva", async () => {
    const meta = await book("Pisos");
    expect(meta.answers).toEqual([{ label: "Servicio", value: "Pisos" }]);
    expect(meta.source).toBe("pisos");
  });

  it("sin servicio, la reserva sale como siempre", async () => {
    const meta = await book();
    expect(Object.keys(meta)).toEqual(["visitor_tz"]);
  });
});
