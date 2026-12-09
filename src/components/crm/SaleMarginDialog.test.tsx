import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { Dialog } from "@/components/ui/dialog";
import SaleMarginDialog from "./SaleMarginDialog";
import type { SaleMargin } from "@/hooks/useProfitability";
import type { CrmSale } from "@/lib/supabase";

const saveMargin = vi.fn(async (_m: SaleMargin) => {});
const resetMargin = vi.fn(async (_id: string) => {});
vi.mock("sonner", () => ({ toast: { error: vi.fn(), success: vi.fn() } }));
vi.mock("@/hooks/useProfitability", () => ({
  useSaveSaleMargin: () => ({ mutateAsync: saveMargin }),
  useResetSaleMargin: () => ({ mutateAsync: resetMargin }),
}));

const sale = { id: "s1", amount: 200, currency: "USD", contact_name: "Ana" } as CrmSale;
const onClose = vi.fn();
const open = (margin?: SaleMargin) =>
  render(<Dialog open><SaleMarginDialog sale={sale} margin={margin} onClose={onClose} /></Dialog>);

beforeEach(() => { saveMargin.mockClear(); resetMargin.mockClear(); onClose.mockClear(); });

describe("SaleMarginDialog", () => {
  it("sin margen guardado empieza en 100 % y guarda solo al pulsar Guardar", () => {
    open();
    const input = screen.getByLabelText("Te queda");
    expect(input).toHaveValue("100");
    fireEvent.change(input, { target: { value: "85,5" } });
    fireEvent.change(screen.getByPlaceholderText("Comisión, impuestos…"), { target: { value: " Stripe " } });
    expect(saveMargin).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Guardar" }));
    expect(saveMargin).toHaveBeenCalledWith({ sale_id: "s1", margin_type: "pct", margin: 85.5, note: "Stripe" });
    expect(onClose).toHaveBeenCalled();
    expect(screen.queryByRole("button", { name: "Volver al 100 %" })).not.toBeInTheDocument();
  });

  it("el % no pasa de 100 y al pasar a dinero mantiene lo que queda", () => {
    open({ sale_id: "s1", margin_type: "pct", margin: 90, note: "" });
    fireEvent.click(screen.getByRole("radio", { name: "$" }));
    expect(screen.getByLabelText("Te queda")).toHaveValue("180");
    fireEvent.click(screen.getByRole("radio", { name: "%" }));
    fireEvent.change(screen.getByLabelText("Te queda"), { target: { value: "140" } });
    fireEvent.click(screen.getByRole("button", { name: "Guardar" }));
    expect(saveMargin).toHaveBeenCalledWith({ sale_id: "s1", margin_type: "pct", margin: 100, note: "" });
  });

  it("una venta ajustada puede volver al 100 %", () => {
    open({ sale_id: "s1", margin_type: "amount", margin: 150, note: "x" });
    fireEvent.click(screen.getByRole("button", { name: "Volver al 100 %" }));
    expect(resetMargin).toHaveBeenCalledWith("s1");
  });
});
