/** @vitest-environment happy-dom */
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ClientSpace } from "@/components/app/client-space";
import { fr } from "@/i18n/fr";

const getMyLoyaltyAction = vi.fn();

vi.mock("next/link", () => ({
  default: ({ children, href }: { children: ReactNode; href: string }) => (
    <a href={href}>{children}</a>
  ),
}));

vi.mock("@/components/app/confirm-dialog", () => ({
  useConfirm: () => vi.fn(),
}));

vi.mock("@/app/actions/customer-auth", () => ({
  completeCustomerSignupAction: vi.fn(),
  deleteMyAccountAction: vi.fn(),
  getCustomerMeAction: vi.fn(),
  logoutCustomerAction: vi.fn(),
  requestCustomerOtpAction: vi.fn(),
  updateMyConsentsAction: vi.fn(),
  updateMyProfileAction: vi.fn(),
  verifyCustomerLoginAction: vi.fn(),
}));

vi.mock("@/app/actions/customer-vouchers", () => ({
  getMyLoyaltyAction: (...args: unknown[]) => getMyLoyaltyAction(...args),
  offerGiftAction: vi.fn(),
}));

const customer = {
  id: "c1",
  customerNumber: "MQ-00003",
  firstName: "Awa",
  lastName: "Ngo",
  birthDay: null,
  birthMonth: null,
  loyaltyConsent: true,
  marketingConsent: false,
  qrToken: "mq1.test",
};

describe("bons dans l’espace client", () => {
  beforeEach(() => {
    getMyLoyaltyAction.mockReset();
    getMyLoyaltyAction.mockResolvedValue({
      ok: true,
      balance: 0,
      towardNext: 0,
      rule: null,
      vouchers: [
        {
          id: "v-active",
          productName: "Buffet midi",
          status: "ACTIVE",
          effectiveStatus: "ACTIVE",
          kind: "PREPAID",
          publicToken: "tok-active",
          displayCode: "AAAA-1111",
          expiresAt: "2027-03-11T10:40:54.000Z",
          transferredOnce: false,
          redeemedTicketId: null,
          redeemedAt: null,
        },
        {
          id: "v-used",
          productName: "Buffet midi",
          status: "REDEEMED",
          effectiveStatus: "REDEEMED",
          kind: "PREPAID",
          publicToken: "tok-used",
          displayCode: "BBBB-2222",
          expiresAt: "2027-01-12T20:22:57.000Z",
          transferredOnce: false,
          redeemedTicketId: "t1",
          redeemedAt: "2026-12-14T09:47:30.589Z",
        },
      ],
    });
  });

  it("retire le bon utilisé des disponibles et l’affiche dans l’historique avec la date", async () => {
    const user = userEvent.setup();
    render(<ClientSpace initialCustomer={customer} />);

    await waitFor(() => {
      expect(getMyLoyaltyAction).toHaveBeenCalled();
    });

    await user.click(screen.getByRole("tab", { name: /Bons/ }));

    expect(
      await screen.findByRole("tab", { name: /Disponibles/ }),
    ).toBeInTheDocument();
    expect(screen.getByText("Buffet midi")).toBeInTheDocument();
    expect(screen.queryByText(fr.client.voucherStatus.REDEEMED)).toBeNull();

    await user.click(screen.getByRole("tab", { name: /Historique/ }));

    expect(
      screen.getByText(fr.client.voucherStatus.REDEEMED),
    ).toBeInTheDocument();
    expect(screen.getByText(/Utilisé le /)).toBeInTheDocument();
    expect(screen.getByText(/14\/12\/2026/)).toBeInTheDocument();
    expect(screen.getByText(/10:47/)).toBeInTheDocument();
  });
});
