import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import OnboardingWizard from "./OnboardingWizard";

const mutate = vi.fn();
let flags: Record<string, boolean> = {};
let step1 = true;

vi.mock("@/hooks/useCrmData", () => ({
  useOnboardingStatus: () => ({ step1, step2: false, completed: step1 ? 1 : 0, flags }),
  useBusinessProfile: () => ({ isLoading: false }),
  useUpsertBusinessProfile: () => ({ mutate }),
}));
vi.mock("@/hooks/usePushNotifications", () => ({
  usePushSubscriptionStatus: () => ({ permission: "default", hasSubscription: false, checked: true }),
  useSubscribeToPush: () => ({ mutate: vi.fn(), isPending: false }),
  isIos: () => false,
  isStandalonePwa: () => false,
}));

describe("OnboardingWizard", () => {
  beforeEach(() => { mutate.mockClear(); flags = {}; step1 = true; });

  it("no marca las notificaciones como requeridas", () => {
    render(<OnboardingWizard onNavigate={() => {}} />);
    expect(screen.getByText("Activar notificaciones")).toBeInTheDocument();
    expect(screen.queryByText("Requerido")).not.toBeInTheDocument();
  });

  it("la X lo hace desaparecer y lo guarda en el perfil", () => {
    flags = { otra: true };
    const { container } = render(<OnboardingWizard onNavigate={() => {}} />);
    fireEvent.click(screen.getByRole("button", { name: "Cerrar" }));
    expect(container).toBeEmptyDOMElement();
    expect(mutate.mock.calls[0][0]).toEqual({ onboarding_flags: { otra: true, wizard_dismissed: true } });
  });

  it("no vuelve a aparecer si ya se cerró", () => {
    flags = { wizard_dismissed: true };
    const { container } = render(<OnboardingWizard onNavigate={() => {}} />);
    expect(container).toBeEmptyDOMElement();
  });

  it("se puede cerrar aunque falten los datos personales", () => {
    step1 = false;
    render(<OnboardingWizard onNavigate={() => {}} />);
    expect(screen.getByRole("button", { name: "Cerrar" })).toBeInTheDocument();
  });
});
