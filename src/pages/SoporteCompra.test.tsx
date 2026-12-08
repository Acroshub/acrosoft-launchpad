import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import SoporteCompra from "./SoporteCompra";

describe("SoporteCompra", () => {
  it("ofrece escribir a soporte por WhatsApp para recuperar la compra", () => {
    render(<SoporteCompra />);
    const link = screen.getByRole("link", { name: /soporte por whatsapp/i });
    expect(link.getAttribute("href")).toMatch(/^https:\/\/wa\.me\/59157697071\?text=/);
  });
});
