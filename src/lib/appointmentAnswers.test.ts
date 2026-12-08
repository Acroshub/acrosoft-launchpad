import { describe, expect, it } from "vitest";
import { appointmentAnswers, buildAppointmentText, buildFormAnswers } from "../../supabase/functions/_shared/appointment-answers";

const fields = [
  { id: "field_name", label: "Name" },
  { id: "field_street", label: "Street Address" },
  { id: "field_zip", label: "ZIP Code" },
];

describe("respuestas de una cita", () => {
  it("sigue el orden del formulario y omite lo vacío", () => {
    expect(buildFormAnswers(fields, { field_zip: "94590", field_name: "John", field_street: "  " }))
      .toEqual([{ label: "Name", value: "John" }, { label: "ZIP Code", value: "94590" }]);
  });

  it("prefiere la copia guardada en la cita sobre la ficha del contacto", () => {
    const contact = { name: "Otro", custom_fields: { form: { field_name: "Nuevo" } } };
    expect(appointmentAnswers({ stored: [{ label: "Name", value: "Original" }], contact, formId: "form", fields }))
      .toEqual([{ label: "Name", value: "Original" }]);
  });

  it("sin copia usa lo del formulario en la ficha, y si tampoco hay, los datos básicos", () => {
    expect(appointmentAnswers({ stored: null, contact: { custom_fields: { form: { field_name: "John" } } }, formId: "form", fields }))
      .toEqual([{ label: "Name", value: "John" }]);
    expect(appointmentAnswers({ stored: null, contact: { name: "John", phone: "+1 555" }, formId: "form", fields }))
      .toEqual([{ label: "Nombre", value: "John" }, { label: "Teléfono", value: "+1 555" }]);
    expect(appointmentAnswers({ stored: null, contact: null, formId: "form", fields })).toEqual([]);
  });

  it("arma el texto para copiar con la fecha y hora del calendario", () => {
    const text = buildAppointmentText({ answers: [{ label: "Name", value: "John" }], date: "2026-12-10", hour: 14, minute: 30, lang: "en" });
    expect(text).toBe("Name: John\n\nDate: Thursday, December 10, 2026\nTime: 2:30 PM");
  });
});
