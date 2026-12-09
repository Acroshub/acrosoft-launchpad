import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import FormCanvas, { type FormCanvasProps } from "./FormCanvas";
import type { FormField, FormSection } from "./CrmForms";

vi.mock("@/hooks/useCrmData", () => ({ useServices: () => ({ data: [] }) }));

const fields: FormField[] = [
  { id: "f1", label: "Nombre completo", type: "text", required: true, locked: true, sectionId: "s1" },
  { id: "f2", label: "Correo", type: "email", required: true, sectionId: "s1" },
  { id: "f3", label: "Mensaje", type: "textarea", required: false, sectionId: "s2" },
];
const sections: FormSection[] = [
  { id: "s1", name: "Tus datos", subtitle: "Cuéntanos quién eres" },
  { id: "s2", name: "Tu mensaje" },
  { id: "s3", name: "Confirmación", isConfirmation: true },
];

const baseProps = (over: Partial<FormCanvasProps> = {}): FormCanvasProps => ({
  fields: fields.map((f) => ({ ...f, sectionId: undefined })),
  sections, multiPage: false, submitLabel: "Enviar solicitud", confirmationMessage: "",
  selectedFieldId: null, typeLabel: (t) => t,
  onSelectField: vi.fn(), onReorder: vi.fn(), onAddField: vi.fn(), onRenameSection: vi.fn(),
  onChangeSubtitle: vi.fn(), onMoveSection: vi.fn(), onRequestDeleteSection: vi.fn(),
  onAddSection: vi.fn(), onAddConfirmation: vi.fn(), onChangeConfirmationMessage: vi.fn(),
  ...over,
});

describe("FormCanvas", () => {
  it("todo en uno: una sola hoja con todos los campos y el botón de envío", () => {
    render(<FormCanvas {...baseProps()} />);
    expect(screen.getByText("Nombre completo")).toBeTruthy();
    expect(screen.getByText("Correo")).toBeTruthy();
    expect(screen.getByText("Mensaje")).toBeTruthy();
    expect(screen.getByText(/Enviar solicitud/)).toBeTruthy();
    expect(screen.queryByText(/Paso 1 de/)).toBeNull();
  });

  it("por páginas: una hoja por página, con pasos y confirmación", () => {
    render(<FormCanvas {...baseProps({ fields, multiPage: true })} />);
    expect(screen.getByText("Paso 1 de 3")).toBeTruthy();
    expect(screen.getByText("Paso 3 de 3")).toBeTruthy();
    expect(screen.getByDisplayValue("Tus datos")).toBeTruthy();
    expect(screen.getByDisplayValue("Cuéntanos quién eres")).toBeTruthy();
    expect(screen.getByText("Página 1 de 3")).toBeTruthy();
    // solo la última hoja (confirmación) envía; las demás dicen Continuar
    expect(screen.getAllByText(/Continuar/)).toHaveLength(2);
    expect(screen.getAllByText(/Enviar solicitud/)).toHaveLength(1);
    // el resumen de confirmación lista los campos de cada página
    expect(screen.getByText("Correo: —")).toBeTruthy();
  });

  it("el botón de configuración abre el campo y la hoja no se puede borrar si tiene campos del sistema", () => {
    const onSelectField = vi.fn();
    render(<FormCanvas {...baseProps({ fields, multiPage: true, onSelectField })} />);
    fireEvent.click(screen.getByLabelText("Configurar Correo"));
    expect(onSelectField).toHaveBeenCalledWith("f2");
    expect(screen.getAllByTitle(/campos obligatorios del sistema/)).toHaveLength(1);
  });

  it("añadir campo en una página pasa el id de esa página", () => {
    const onAddField = vi.fn();
    render(<FormCanvas {...baseProps({ fields, multiPage: true, onAddField })} />);
    fireEvent.click(screen.getAllByText("Añadir campo")[1]);
    expect(onAddField).toHaveBeenCalledWith("s2");
  });
});
