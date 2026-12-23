/** @vitest-environment happy-dom */
import { render, screen, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { CustomerActivate } from "@/components/app/customer-activate";
import { ClientSpace } from "@/components/app/client-space";
import { fr } from "@/i18n/fr";

const replace = vi.fn();
const activateCustomerByLinkAction = vi.fn();
const getCustomerMeAction = vi.fn();
const getMyLoyaltyAction = vi.fn();

vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace }),
  unstable_rethrow: (error: unknown) => {
    if (
      typeof error === "object" &&
      error !== null &&
      "digest" in error &&
      typeof error.digest === "string" &&
      error.digest.startsWith("NEXT_REDIRECT")
    ) {
      throw error;
    }
  },
}));

vi.mock("next/link", () => ({
  default: ({ children, href }: { children: ReactNode; href: string }) => (
    <a href={href}>{children}</a>
  ),
}));

vi.mock("next/image", () => ({
  default: ({ alt }: { alt: string }) => {
    // Test double for next/image in happy-dom.
    // eslint-disable-next-line @next/next/no-img-element
    return <img alt={alt} />;
  },
}));

vi.mock("@/components/app/confirm-dialog", () => ({
  useConfirm: () => vi.fn(),
}));

vi.mock("@/app/actions/customer-auth", () => ({
  activateCustomerByLinkAction: (...args: unknown[]) =>
    activateCustomerByLinkAction(...args),
  getCustomerMeAction: (...args: unknown[]) => getCustomerMeAction(...args),
  completeCustomerSignupAction: vi.fn(),
  deleteMyAccountAction: vi.fn(),
  logoutCustomerAction: vi.fn(),
  requestCustomerOtpAction: vi.fn(),
  updateMyConsentsAction: vi.fn(),
  updateMyProfileAction: vi.fn(),
  verifyCustomerLoginAction: vi.fn(),
}));

vi.mock("@/app/actions/customer-vouchers", () => ({
  getMyLoyaltyAction: (...args: unknown[]) => getMyLoyaltyAction(...args),
  offerGiftAction: vi.fn(),
  acceptIncomingGiftAction: vi.fn(),
}));

const TOKEN = "e".repeat(43);

describe("activation de l’espace client", () => {
  beforeEach(() => {
    replace.mockReset();
    activateCustomerByLinkAction.mockReset();
    getCustomerMeAction.mockReset();
    getMyLoyaltyAction.mockReset();
    getMyLoyaltyAction.mockResolvedValue({ ok: false });
  });

  it("active le lien sans vérifier la session avant", async () => {
    const order: string[] = [];
    activateCustomerByLinkAction.mockImplementation(async () => {
      order.push("activate");
      return { ok: false as const, reason: "INVALID" as const };
    });
    getCustomerMeAction.mockImplementation(async () => {
      order.push("me");
      return { ok: false as const, reason: "UNAUTHORIZED" as const };
    });

    render(<CustomerActivate token={TOKEN} />);

    expect(
      await screen.findByText(fr.client.activateInvalid),
    ).toBeInTheDocument();
    expect(order[0]).toBe("activate");
    expect(order.filter((step) => step === "activate")).toHaveLength(1);
    expect(activateCustomerByLinkAction).toHaveBeenCalledWith({ token: TOKEN });
  });

  it("ouvre l’espace déjà connu sans écran de chargement", async () => {
    render(
      <ClientSpace
        initialCustomer={{
          id: "c1",
          customerNumber: "C-12",
          firstName: "Awa",
          lastName: "Ngo",
          birthDay: null,
          birthMonth: null,
          loyaltyConsent: false,
          marketingConsent: false,
          qrToken: "mq1.test",
        }}
      />,
    );

    expect(
      screen.getByRole("heading", {
        name: fr.client.hello.replace("{name}", "Awa"),
      }),
    ).toBeInTheDocument();
    expect(
      screen.queryByText(fr.client.activatePending),
    ).not.toBeInTheDocument();
    await waitFor(() => {
      expect(getMyLoyaltyAction).toHaveBeenCalled();
    });
    await waitFor(() => {
      expect(getCustomerMeAction).toHaveBeenCalled();
    });
  });
});
