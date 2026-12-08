import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import PublicViewLinkCard from "./PublicViewLinkCard";

const reveal = vi.fn();
vi.mock("@/hooks/useCrmData", () => ({
  useUpdateCalendarConfig: () => ({ mutateAsync: vi.fn(), isPending: false }),
  useSetCalendarViewPassword: () => ({ mutateAsync: vi.fn(), isPending: false }),
  useRevealCalendarViewPassword: () => ({ mutateAsync: reveal, isPending: false }),
}));

const card = (token: string | null, canEdit = true) =>
  render(<PublicViewLinkCard calendarId="cal-1" token={token} canEdit={canEdit} />);

describe("link público en la configuración", () => {
  it("muestra la contraseña guardada solo al pedirla y la vuelve a ocultar", async () => {
    reveal.mockResolvedValue("robles2026");
    card("a".repeat(64));
    expect(screen.queryByText("robles2026")).toBeNull();
    expect(reveal).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "Ver contraseña" }));
    expect(await screen.findByText("robles2026")).toBeInTheDocument();
    expect(reveal).toHaveBeenCalledWith("cal-1");

    fireEvent.click(screen.getByRole("button", { name: "Ocultar contraseña" }));
    expect(screen.queryByText("robles2026")).toBeNull();
  });

  it("explica qué hacer si la contraseña es anterior y no se puede mostrar", async () => {
    reveal.mockResolvedValue(null);
    card("a".repeat(64));
    fireEvent.click(screen.getByRole("button", { name: "Ver contraseña" }));
    expect(await screen.findByText(/Guárdala de nuevo/)).toBeInTheDocument();
  });

  it("no ofrece verla sin permiso de edición ni con el link apagado", () => {
    card("a".repeat(64), false);
    expect(screen.queryByRole("button", { name: "Ver contraseña" })).toBeNull();
    card(null);
    expect(screen.queryByRole("button", { name: "Ver contraseña" })).toBeNull();
  });
});
