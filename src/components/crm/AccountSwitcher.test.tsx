import { fireEvent, render, screen } from "@testing-library/react";
import { beforeAll, describe, expect, it, vi } from "vitest";
import AccountSwitcher from "./AccountSwitcher";
import { AccountContext, type Account } from "@/hooks/accountContext";

const account = (id: string, name: string, isMain = false): Account => ({
  id, name, isMain, isSubaccount: !isMain, suspended: false, staff: null,
  role: isMain ? "owner" : "agency_admin",
});

const main = account("main", "Acros Software LLC", true);
const accounts = [main, account("geo", "Geo Tree Service"), account("jardin", "Jardinería Pérez")];

const open = (list = accounts) => {
  const switchAccount = vi.fn();
  render(
    <AccountContext.Provider value={{ account: main, accounts: list, switchAccount, patchStaff: vi.fn(), patchSuspended: vi.fn() }}>
      <AccountSwitcher />
    </AccountContext.Provider>,
  );
  const trigger = screen.queryByRole("button", { name: /Cambiar de cuenta/ });
  if (trigger) fireEvent.click(trigger);
  return { switchAccount, trigger };
};

beforeAll(() => {
  // cmdk los usa y jsdom no los trae
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
  Element.prototype.scrollIntoView = vi.fn();
});

describe("AccountSwitcher", () => {
  it("no aparece con una sola cuenta", () => {
    expect(open([main]).trigger).toBeNull();
  });

  it("busca por nombre sin importar tildes y cambia de cuenta", () => {
    const { switchAccount } = open();
    fireEvent.change(screen.getByPlaceholderText("Buscar cuenta…"), { target: { value: "jardineria" } });
    expect(screen.queryByText("Geo Tree Service")).not.toBeInTheDocument();
    fireEvent.click(screen.getByText("Jardinería Pérez"));
    expect(switchAccount).toHaveBeenCalledWith("jardin");
  });

  it("las pausadas van en su propio grupo, debajo de las activas", () => {
    open([main, { ...account("ana", "Ana Trees"), suspended: true }, account("geo", "Geo Tree Service")]);
    expect(screen.getByRole("group", { name: "Subcuentas" })).not.toHaveTextContent("Ana Trees");
    expect(screen.getByRole("group", { name: "Pausadas" })).toHaveTextContent("Ana Trees");
    const names = screen.getAllByRole("option").map((o) => o.getAttribute("title"));
    expect(names).toEqual(["Acros Software LLC", "Geo Tree Service", "Ana Trees"]);
  });

  it("«Login as Staff» solo aparece para quien puede mirar como staff", () => {
    open();
    expect(screen.queryByText("Login as Staff")).toBeNull();
  });

  it("sin pausadas no aparece el grupo", () => {
    open();
    expect(screen.queryByText("Pausadas")).toBeNull();
  });

  it("elegir la cuenta actual solo cierra la lista", () => {
    const { switchAccount } = open();
    fireEvent.click(screen.getByRole("option", { name: /Acros Software LLC/ }));
    expect(switchAccount).not.toHaveBeenCalled();
    expect(screen.queryByPlaceholderText("Buscar cuenta…")).not.toBeInTheDocument();
  });
});
