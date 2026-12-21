import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { CommPerson } from "@/lib/comms";

const send = vi.hoisted(() => ({ mutateAsync: vi.fn() }));

vi.mock("@/hooks/useComms", () => ({
  useSendCommEmail: () => ({ mutateAsync: send.mutateAsync, isPending: false }),
  useSendCommSms: () => ({ mutateAsync: vi.fn(), isPending: false }),
}));

import { EmailComposer } from "./CommParts";

const person = (p: Partial<CommPerson>): CommPerson => ({
  key: "14154249613", kind: "contact", account_id: "a1", account_name: "Geo tree service", is_main: false,
  contact_id: "c1", name: "Ana", email: "ana@example.com", phone: "(415) 424-9613", ...p,
});
const ONE = [person({})];
const TWO = [
  person({ account_id: "main", account_name: "Acros Software LLC", is_main: true, contact_id: "c0" }),
  person({}),
];

const setWidth = (w: number) => Object.defineProperty(window, "innerWidth", { configurable: true, writable: true, value: w });
const renderComposer = (people: CommPerson[]) => render(<EmailComposer people={people} phoneKey="14154249613" />);

beforeEach(() => { send.mutateAsync.mockReset().mockResolvedValue({ id: "m1" }); });
afterEach(() => { cleanup(); setWidth(1024); });

describe("EmailComposer en teléfono (por pasos)", () => {
  beforeEach(() => setWidth(375));

  it("con una sola cuenta «De» ya viene elegido y arranca pidiendo el «Para»", async () => {
    renderComposer(ONE);
    expect(await screen.findByLabelText("Para")).toHaveValue("ana@example.com");
    expect(screen.getByText("Geo tree service")).toBeInTheDocument(); // resumen de «De»
    expect(screen.queryByRole("combobox")).toBeNull();
    expect(screen.queryByLabelText("Asunto")).toBeNull();
    expect(screen.queryByPlaceholderText("Mensaje")).toBeNull();
    expect(screen.queryByText("Atrás")).toBeNull();
  });

  it("cada paso se resume y se puede volver sin perder lo escrito; al final aparece el mensaje", async () => {
    renderComposer(ONE);
    fireEvent.click(await screen.findByLabelText("Siguiente"));

    const subject = await screen.findByLabelText("Asunto");
    expect(screen.getByText("ana@example.com")).toBeInTheDocument(); // «Para» resumido
    expect(screen.getByLabelText("Siguiente")).toBeDisabled(); // sin asunto no avanza
    fireEvent.change(subject, { target: { value: "Reunión del martes" } });
    expect(screen.getByLabelText("Siguiente")).toBeEnabled();

    fireEvent.click(screen.getByText("Atrás")); // vuelve a «Para»
    expect(await screen.findByLabelText("Para")).toHaveValue("ana@example.com");
    fireEvent.click(screen.getByLabelText("Siguiente"));
    expect(await screen.findByLabelText("Asunto")).toHaveValue("Reunión del martes");

    fireEvent.click(screen.getByLabelText("Siguiente"));
    expect(await screen.findByPlaceholderText("Mensaje")).toBeInTheDocument();
    expect(screen.getByText("Reunión del martes")).toBeInTheDocument(); // «Asunto» resumido
    expect(screen.queryByLabelText("Asunto")).toBeNull();
  });

  it("no deja avanzar con un correo inválido", async () => {
    renderComposer(ONE);
    fireEvent.change(await screen.findByLabelText("Para"), { target: { value: "no-es-un-correo" } });
    expect(screen.getByLabelText("Siguiente")).toBeDisabled();
    fireEvent.change(screen.getByLabelText("Para"), { target: { value: "otro@example.com" } });
    expect(screen.getByLabelText("Siguiente")).toBeEnabled();
  });

  it("con varias cuentas arranca eligiendo «De»", async () => {
    renderComposer(TWO);
    const select = await screen.findByRole("combobox", { name: "De" });
    expect(screen.queryByLabelText("Para")).toBeNull();
    // Las cuentas de la persona: primero la principal, después las subcuentas.
    expect(Array.from((select as HTMLSelectElement).options).map((o) => o.text)).toEqual(["Acros Software LLC", "Geo tree service"]);
    fireEvent.change(select, { target: { value: "a1" } });
    fireEvent.click(screen.getByLabelText("Siguiente"));
    expect(await screen.findByLabelText("Para")).toBeInTheDocument();
    expect(screen.getByText("Geo tree service")).toBeInTheDocument(); // «De» resumido con la cuenta elegida
  });

  it("envía con lo elegido y vuelve a pedir solo el asunto para el siguiente correo", async () => {
    renderComposer(ONE);
    fireEvent.click(await screen.findByLabelText("Siguiente"));
    fireEvent.change(await screen.findByLabelText("Asunto"), { target: { value: "Hola" } });
    fireEvent.click(screen.getByLabelText("Siguiente"));
    fireEvent.change(await screen.findByPlaceholderText("Mensaje"), { target: { value: "¿Confirmamos la cita?" } });
    fireEvent.click(screen.getByTitle("Enviar correo"));

    await waitFor(() => expect(send.mutateAsync).toHaveBeenCalledWith({
      to: "ana@example.com", subject: "Hola", body: "¿Confirmamos la cita?",
      account_id: "a1", contact_id: "c1", phone: "14154249613",
    }));
    expect(await screen.findByLabelText("Asunto")).toHaveValue("");
    expect(screen.queryByPlaceholderText("Mensaje")).toBeNull();
  });
});

describe("EmailComposer en PC", () => {
  it("se ve todo a la vez, como antes: De, Para, Asunto y el mensaje", async () => {
    setWidth(1024);
    renderComposer(ONE);
    expect(await screen.findByPlaceholderText("correo@ejemplo.com")).toHaveValue("ana@example.com");
    expect(screen.getByText("De")).toBeInTheDocument();
    expect(screen.getByText("Asunto")).toBeInTheDocument();
    expect(screen.getByPlaceholderText("Mensaje")).toBeInTheDocument();
    expect(screen.queryByLabelText("Siguiente")).toBeNull();
    expect(screen.queryByText("Atrás")).toBeNull();
  });
});
