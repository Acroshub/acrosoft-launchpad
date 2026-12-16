import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// Calendario de GH Tree Services (en inglés, con SMS activado): el formulario pide Name, Phone Number y la dirección.
const TZ = Intl.DateTimeFormat().resolvedOptions().timeZone;
const day = { open: true, slots: [{ from: "6:00 AM", to: "10:00 PM" }] };
const CALENDAR_ID = "cdf76e4d-b80f-40d2-bbd8-e7b09f2a6c97";
const FORM_FIELDS = [
  { id: "field_name", type: "text", label: "Name", required: true },
  { id: "field_phone", type: "phone", label: "Phone Number", required: true },
  { id: "field_street", type: "text", label: "Street Address", required: true },
  { id: "field_city", type: "text", label: "City", required: true },
  { id: "field_state", type: "text", label: "State", required: true },
  { id: "field_zip", type: "text", label: "ZIP Code", required: true },
];

const state = vi.hoisted(() => ({ smsEnabled: true }));

vi.mock("@/hooks/useCrmData", () => ({
  usePublicCalendar: () => ({
    data: {
      calendar: {
        id: CALENDAR_ID, name: "Book your appointment", description: null, duration_min: 60, buffer_min: 0, min_advance_hours: 0, max_future_days: 60,
        timezone: TZ, language: "en", linked_form_id: "form-1", facebook_pixel_id: null, slug: null, sms_reminders_enabled: state.smsEnabled,
        availability: { Dom: day, Lun: day, Mar: day, "Mié": day, Jue: day, Vie: day, "Sáb": day },
      },
      profile: { business_name: "GH tree services and landscaping", color_primary: "#2563EB", theme: "default" },
      blockedSlots: [],
      formFields: FORM_FIELDS,
    },
    isLoading: false,
  }),
  usePublicAppointments: () => ({ data: [], isLoading: false }),
}));

import CalendarRenderer from "./CalendarRenderer";

const fetchMock = vi.fn();

beforeEach(() => {
  state.smsEnabled = true;
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(2026, 10, 10, 8, 0, 0));
  fetchMock.mockReset();
  fetchMock.mockImplementation(() => Promise.resolve({ ok: true, json: () => Promise.resolve({ appointment_id: "a1" }) }));
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

async function goToForm() {
  fireEvent.click(screen.getAllByRole("button", { name: "11" })[0]);
  const slot = (await screen.findAllByRole("button", { name: /\d{1,2}:\d{2}/ }))[0];
  fireEvent.click(slot);
  fireEvent.click(screen.getAllByRole("button", { name: /continue with/i })[0]);
  await screen.findByText(/your details/i);
}

function fillForm(container: HTMLElement) {
  const text = Array.from(container.querySelectorAll('input[type="text"]')) as HTMLInputElement[]; // Name, Street, City, State, ZIP
  ["Ana Smith", "12 Oak St", "Boxford", "MA", "01921"].forEach((v, i) => fireEvent.change(text[i], { target: { value: v } }));
  fireEvent.change(container.querySelector('input[type="tel"]') as HTMLInputElement, { target: { value: "7815551234" } });
}

const bookingBody = () => JSON.parse(fetchMock.mock.calls.find((c) => String(c[0]).includes("crm-calendar-book"))?.[1].body);

describe("CalendarRenderer — consentimiento de SMS", () => {
  it("muestra el checkbox de SMS SIN marcar, con el remitente (Acros Software LLC), STOP/HELP y los enlaces a Privacy y Terms en inglés", async () => {
    render(<CalendarRenderer calendarId={CALENDAR_ID} />);
    await goToForm();

    const box = screen.getByTestId("sms-consent-checkbox") as HTMLInputElement;
    expect(box.checked).toBe(false);
    const block = screen.getByTestId("sms-consent-block").textContent ?? "";
    expect(block).toContain("Acros Software");
    expect(block).toContain("Acros Software LLC");
    expect(block).not.toContain("GH tree services and landscaping"); // nunca en nombre del negocio cliente
    expect(block).toMatch(/Reply STOP/);
    expect(block).toMatch(/HELP/);
    expect(block).toMatch(/msg & data rates may apply/i);
    expect(block).toMatch(/frequency varies/i);
    expect(block).toContain("Optional.");

    const hrefs = screen.getAllByRole("link").map((a) => a.getAttribute("href"));
    expect(hrefs).toContain("/privacy-policy");
    expect(hrefs).toContain("/terms-and-conditions");
    expect(hrefs).not.toContain("/terminos_y_politicas_de_privacidad");
  });

  it("es opcional: reserva sin marcarlo y NO manda sms_consent", async () => {
    const { container } = render(<CalendarRenderer calendarId={CALENDAR_ID} />);
    await goToForm();
    fillForm(container);
    fireEvent.click(screen.getByRole("button", { name: /confirm appointment/i }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    expect(bookingBody()).not.toHaveProperty("sms_consent");
  });

  it("si lo marca, manda sms_consent con el texto exacto que vio (prueba del consentimiento)", async () => {
    const { container } = render(<CalendarRenderer calendarId={CALENDAR_ID} />);
    await goToForm();
    fillForm(container);
    fireEvent.click(screen.getByTestId("sms-consent-checkbox"));
    const seen = screen.getByTestId("sms-consent-block").textContent;
    fireEvent.click(screen.getByRole("button", { name: /confirm appointment/i }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));

    const { sms_consent } = bookingBody();
    expect(sms_consent.accepted).toBe(true);
    expect(sms_consent.text).toContain("I agree to receive appointment confirmation and reminder text messages from Acros Software LLC.");
    expect(sms_consent.text).toContain("Reply STOP to opt out");
    expect(sms_consent.text).toBe(seen);
  });

  it("el de SMS es el único checkbox: los términos se aceptan al confirmar, con enlaces a Terms y Privacy", async () => {
    const { container } = render(<CalendarRenderer calendarId={CALENDAR_ID} />);
    await goToForm();
    expect(container.querySelectorAll('input[type="checkbox"]')).toHaveLength(1);
    expect(screen.getByTestId("booking-terms").textContent).toBe("By confirming, you agree to our Terms and Privacy Policy.");
  });

  it("un calendario sin SMS activado no muestra el checkbox", async () => {
    state.smsEnabled = false;
    render(<CalendarRenderer calendarId={CALENDAR_ID} />);
    await goToForm();
    expect(screen.queryByTestId("sms-consent-block")).toBeNull();
  });
});

describe("CalendarRenderer — botón de confirmar y opciones para landings", () => {
  const confirmBtn = () => screen.getByRole("button", { name: /confirm appointment/i }) as HTMLButtonElement;

  it("el botón está bloqueado hasta llenar TODOS los datos obligatorios; el checkbox de SMS no cuenta", async () => {
    const { container } = render(<CalendarRenderer calendarId={CALENDAR_ID} />);
    await goToForm();
    expect(confirmBtn().disabled).toBe(true);
    expect(screen.queryByTestId("booking-incomplete")).toBeNull(); // sin texto de «faltan datos»: basta el botón bloqueado

    fillForm(container);
    expect(confirmBtn().disabled).toBe(false);
    expect(screen.queryByTestId("booking-incomplete")).toBeNull();

    const zip = Array.from(container.querySelectorAll('input[type="text"]')).pop() as HTMLInputElement;
    fireEvent.change(zip, { target: { value: "   " } });
    expect(confirmBtn().disabled).toBe(true);
  });

  it("un teléfono incompleto mantiene el botón bloqueado", async () => {
    const { container } = render(<CalendarRenderer calendarId={CALENDAR_ID} />);
    await goToForm();
    fillForm(container);
    fireEvent.change(container.querySelector('input[type="tel"]') as HTMLInputElement, { target: { value: "78" } });
    expect(confirmBtn().disabled).toBe(true);
  });

  it("hideSmsConsent: no muestra el checkbox y la reserva sale sin sms_consent", async () => {
    const { container } = render(<CalendarRenderer calendarId={CALENDAR_ID} hideSmsConsent />);
    await goToForm();
    expect(screen.queryByTestId("sms-consent-block")).toBeNull();
    fillForm(container);
    fireEvent.click(confirmBtn());
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    expect(bookingBody()).not.toHaveProperty("sms_consent");
  });

  it("hideTitle: oculta el nombre del calendario (por defecto se ve)", () => {
    render(<CalendarRenderer calendarId={CALENDAR_ID} />);
    expect(screen.getByRole("heading", { name: "Book your appointment" })).toBeTruthy();
    cleanup();
    render(<CalendarRenderer calendarId={CALENDAR_ID} hideTitle />);
    expect(screen.queryByRole("heading", { name: "Book your appointment" })).toBeNull();
  });
});
