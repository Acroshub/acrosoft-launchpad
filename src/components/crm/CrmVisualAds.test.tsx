import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";
import CrmVisualAds from "./CrmVisualAds";

vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });

type Row = Record<string, unknown>;
let ads: Row[] = [];
let keys: Row[] = [];
const updateMutate = vi.fn();
const removeMutate = vi.fn();
const createMutate = vi.fn();
const revokeMutate = vi.fn();
const writeText = vi.fn(async (_: string) => {});
let fetched: Row[] = []; // lo que trae el botón Actualizar
const refetch = vi.fn(async () => ({ data: fetched, error: null }));
const toastSuccess = vi.fn();

vi.mock("sonner", () => ({ toast: { error: vi.fn(), success: (m: string) => toastSuccess(m) } }));
const copyAdImage = vi.fn(async (_s: unknown) => "original");
vi.mock("@/lib/copyImage", async (orig) => ({ ...(await orig<typeof import("@/lib/copyImage")>()), copyAdImage: (s: unknown) => copyAdImage(s) }));
vi.mock("@/hooks/useVisualAds", () => ({
  useVisualAds: () => ({ data: ads, isLoading: false, isFetching: false, refetch }),
  useVisualAdThumbs: () => ({ data: { "u/1.jpg": "https://thumbs.test/1.jpg" } }),
  useVisualAdMutations: () => ({ update: { mutate: updateMutate }, remove: { mutate: removeMutate, isPending: false } }),
  useExtensionKeys: () => ({ data: keys, isLoading: false }),
  useExtensionKeyMutations: () => ({
    create: { mutate: createMutate, isPending: false },
    revoke: { mutate: revokeMutate },
    remove: { mutate: vi.fn() },
  }),
}));

const ad = (p: Record<string, unknown> = {}) => ({
  id: "r1", created_at: "2026-12-10T10:00:00Z", ad_library_id: "1869870947369576",
  page_id: "111", page_name: "Gray Brothers Tree Service", body: "Free estimate today", headline: "Tree removal in Austin",
  cta: "Learn more", landing_url: "https://www.graytrees.com/oferta", platforms: ["facebook", "instagram"], format: "image",
  is_active: false, started_at: "2026-11-01", ended_at: "2026-11-10", media: [], media_refreshed_at: "2026-12-10T10:00:00Z",
  thumb_path: "u/1.jpg", thumb_w: 360, thumb_h: 360, is_favorite: false, tags: [], ...p,
});

beforeEach(() => {
  ads = []; keys = [];
  [updateMutate, removeMutate, createMutate, revokeMutate, writeText, refetch, toastSuccess, copyAdImage].forEach((f) => f.mockClear());
  Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
});

describe("CrmVisualAds", () => {
  it("Actualizar trae lo nuevo y avisa cuántos anuncios llegaron", async () => {
    ads = [ad()];
    fetched = [ad(), ad({ id: "r2" }), ad({ id: "r3" })];
    render(<CrmVisualAds />);
    fireEvent.click(screen.getByRole("button", { name: "Actualizar" }));
    await vi.waitFor(() => expect(toastSuccess).toHaveBeenCalledWith("2 anuncios nuevos"));
    expect(refetch).toHaveBeenCalledTimes(1);
  });

  it("Actualizar sin novedades dice que está al día, también con el tablero vacío", async () => {
    fetched = [];
    render(<CrmVisualAds />);
    fireEvent.click(screen.getByRole("button", { name: "Actualizar" }));
    await vi.waitFor(() => expect(toastSuccess).toHaveBeenCalledWith("Todo al día"));
  });

  it("sin anuncios invita a conectar la extensión", () => {
    render(<CrmVisualAds />);
    expect(screen.getByText(/aparecerán aquí/i)).toBeTruthy();
    expect(screen.getByRole("button", { name: /conectar extensión/i })).toBeTruthy();
  });

  it("muestra cada anuncio con su marca y cuántos días corrió", () => {
    ads = [ad()];
    render(<CrmVisualAds />);
    expect(screen.getByText("Gray Brothers Tree Service")).toBeTruthy();
    expect(screen.getByText(/Terminado · 9 días/)).toBeTruthy();
    expect(screen.getByRole("button", { name: /abrir anuncio de gray brothers/i })).toBeTruthy();
  });

  it("los chips cuentan y filtran favoritos y estado", () => {
    ads = [
      ad(),
      ad({ id: "r2", ad_library_id: "2002", page_name: "Beta HVAC", is_favorite: true, is_active: true, thumb_path: null }),
    ];
    render(<CrmVisualAds />);
    const filters = within(screen.getByRole("radiogroup", { name: /filtrar anuncios/i }));
    expect(filters.getByRole("radio", { name: /Todos\s*2/ })).toBeTruthy();
    fireEvent.click(filters.getByRole("radio", { name: /Favoritos/ }));
    expect(screen.queryByText("Gray Brothers Tree Service")).toBeNull();
    expect(screen.getByText("Beta HVAC")).toBeTruthy();
  });

  it("filtra por etiqueta y la suelta si ya nadie la usa", () => {
    ads = [ad({ tags: ["video"] }), ad({ id: "r2", ad_library_id: "2002", page_name: "Beta HVAC", tags: [] })];
    const { rerender } = render(<CrmVisualAds />);
    const tagGroup = within(screen.getByRole("radiogroup", { name: /filtrar por etiqueta/i }));
    fireEvent.click(tagGroup.getByRole("radio", { name: /video/ }));
    expect(screen.queryByText("Beta HVAC")).toBeNull();
    ads = [ad({ tags: [] }), ad({ id: "r2", ad_library_id: "2002", page_name: "Beta HVAC", tags: [] })];
    rerender(<CrmVisualAds />);
    expect(screen.getByText("Beta HVAC")).toBeTruthy();
  });

  it("el buscador encuentra por marca y avisa si nada coincide", () => {
    ads = [ad(), ad({ id: "r2", ad_library_id: "2002", page_name: "Beta HVAC" })];
    render(<CrmVisualAds />);
    fireEvent.change(screen.getByLabelText("Buscar"), { target: { value: "hvac" } });
    expect(screen.queryByText("Gray Brothers Tree Service")).toBeNull();
    expect(screen.getByText("Beta HVAC")).toBeTruthy();
    fireEvent.change(screen.getByLabelText("Buscar"), { target: { value: "zzz" } });
    expect(screen.getByText("Nada coincide")).toBeTruthy();
  });

  it("la estrella de la tarjeta marca el favorito", () => {
    ads = [ad()];
    render(<CrmVisualAds />);
    fireEvent.click(screen.getByRole("button", { name: /marcar como favorito/i }));
    expect(updateMutate).toHaveBeenCalledWith({ id: "r1", is_favorite: true }, expect.anything());
  });

  it("Copiar imagen en la tarjeta y en el detalle copia la original y luego la miniatura como respaldo", async () => {
    ads = [ad({ media: [{ type: "image", url: "https://scontent.test/ad.jpg" }] })];
    render(<CrmVisualAds />);
    fireEvent.click(screen.getByRole("button", { name: "Copiar imagen" }));
    await vi.waitFor(() => expect(toastSuccess).toHaveBeenCalledWith("Imagen copiada"));
    expect(copyAdImage).toHaveBeenCalledWith([
      { url: "https://scontent.test/ad.jpg", kind: "original" }, { url: "https://thumbs.test/1.jpg", kind: "thumb" },
    ]);
    fireEvent.click(screen.getByRole("button", { name: /abrir anuncio de gray brothers/i }));
    const dialog = screen.getByRole("dialog");
    copyAdImage.mockResolvedValueOnce("thumb");
    fireEvent.click(within(dialog).getByRole("button", { name: /copiar imagen/i }));
    await vi.waitFor(() => expect(toastSuccess).toHaveBeenCalledWith("Miniatura copiada"));
  });

  it("sin imagen ni miniatura no aparece Copiar imagen", () => {
    ads = [ad({ thumb_path: null })];
    render(<CrmVisualAds />);
    expect(screen.queryByRole("button", { name: "Copiar imagen" })).toBeNull();
  });

  it("el detalle abre el link público de la Biblioteca y lo copia", () => {
    ads = [ad({ tags: ["video"] })];
    render(<CrmVisualAds />);
    fireEvent.click(screen.getByRole("button", { name: /abrir anuncio de gray brothers/i }));
    const link = screen.getByRole("link", { name: /abrir en meta/i }) as HTMLAnchorElement;
    expect(link.href).toBe("https://www.facebook.com/ads/library/?id=1869870947369576");
    expect(link.rel).toContain("noopener");
    expect(screen.getByText("Tree removal in Austin")).toBeTruthy();
    expect(screen.getByRole("link", { name: /graytrees\.com/ })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /copiar link/i }));
    expect(writeText).toHaveBeenCalledWith("https://www.facebook.com/ads/library/?id=1869870947369576");
  });

  it("añade una etiqueta normalizada desde el detalle y la quita con la ×", () => {
    ads = [ad({ tags: ["video"] })];
    render(<CrmVisualAds />);
    fireEvent.click(screen.getByRole("button", { name: /abrir anuncio de gray brothers/i }));
    fireEvent.click(screen.getByRole("button", { name: /añadir etiqueta/i }));
    const input = screen.getByLabelText("Nueva etiqueta");
    fireEvent.change(input, { target: { value: "  Gancho   Fuerte " } });
    fireEvent.keyDown(input, { key: "Enter" });
    expect(updateMutate).toHaveBeenCalledWith({ id: "r1", tags: ["video", "gancho fuerte"] }, expect.anything());
    fireEvent.click(screen.getByRole("button", { name: /quitar etiqueta video/i }));
    expect(updateMutate).toHaveBeenCalledWith({ id: "r1", tags: [] }, expect.anything());
  });

  it("eliminar pide un segundo toque", () => {
    ads = [ad()];
    render(<CrmVisualAds />);
    fireEvent.click(screen.getByRole("button", { name: /abrir anuncio de gray brothers/i }));
    fireEvent.click(screen.getByRole("button", { name: /^eliminar$/i }));
    expect(removeMutate).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: /seguro/i }));
    expect(removeMutate).toHaveBeenCalledWith(expect.objectContaining({ id: "r1", thumb_path: "u/1.jpg" }), expect.anything());
  });

  it("crear una llave la muestra una sola vez para copiarla", () => {
    ads = [ad()];
    keys = [{ id: "k1", label: "Extensión de Chrome", key_hint: "ab12", last_used_at: null, revoked_at: null, created_at: "2026-12-18T00:00:00Z" }];
    createMutate.mockImplementation((_: unknown, opts: { onSuccess: (t: string) => void }) => opts.onSuccess("vad_" + "a".repeat(48)));
    render(<CrmVisualAds />);
    fireEvent.click(screen.getByRole("button", { name: /^extensión$/i }));
    expect(screen.getByText("•••• ab12")).toBeTruthy();
    expect(screen.getByText("Sin usar")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /crear llave/i }));
    expect(screen.getByTestId("new-key").textContent).toBe("vad_" + "a".repeat(48));
    expect(screen.getByText(/no se vuelve a mostrar/i)).toBeTruthy();
  });

  it("revocar una llave pide confirmar", () => {
    ads = [ad()];
    keys = [{ id: "k1", label: "Extensión de Chrome", key_hint: "ab12", last_used_at: "2026-12-18T10:00:00Z", revoked_at: null, created_at: "2026-12-18T00:00:00Z" }];
    render(<CrmVisualAds />);
    fireEvent.click(screen.getByRole("button", { name: /^extensión$/i }));
    fireEvent.click(screen.getByRole("button", { name: /revocar/i }));
    expect(revokeMutate).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: /seguro/i }));
    expect(revokeMutate).toHaveBeenCalledWith("k1");
  });
});
