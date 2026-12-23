/** @vitest-environment happy-dom */
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { applyVoucherToOrderAction } from "@/app/actions/vouchers";
import { VoucherValidatePanel } from "@/components/app/voucher-validate-panel";
import { fr } from "@/i18n/fr";

vi.mock("@/app/actions/vouchers", () => ({
  applyVoucherToOrderAction: vi.fn(),
}));

vi.mock("@/lib/ui-sound", () => ({
  playScanAcceptedSound: vi.fn(),
  playScanRejectedSound: vi.fn(),
  unlockUiAudio: vi.fn(),
}));

vi.mock("sonner", () => ({
  toast: { success: vi.fn(), error: vi.fn() },
}));

describe("VoucherValidatePanel", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    Object.defineProperty(navigator, "mediaDevices", {
      configurable: true,
      value: {
        getUserMedia: vi.fn().mockRejectedValue(new Error("denied")),
      },
    });
  });

  it("ouvre le scanner plein écran pour valider un bon", async () => {
    const user = userEvent.setup();
    render(
      <VoucherValidatePanel
        orderId="order-1"
        expectedVersion={1}
        onApplied={vi.fn()}
      />,
    );

    await user.click(
      screen.getByRole("button", { name: fr.salle.voucherValidate }),
    );

    expect(
      await screen.findByRole("dialog", { name: fr.salle.voucherValidate }),
    ).toBeInTheDocument();
    expect(
      screen.getAllByText(fr.salle.voucherValidateHint).length,
    ).toBeGreaterThan(0);
  });

  it("accepte un bon saisi et notifie le parent", async () => {
    const user = userEvent.setup();
    const onApplied = vi.fn();
    vi.mocked(applyVoucherToOrderAction).mockResolvedValue({
      ok: true,
      voucherPublicToken: "tok",
    } as never);

    render(
      <VoucherValidatePanel
        orderId="order-1"
        expectedVersion={3}
        onApplied={onApplied}
      />,
    );

    await user.click(
      screen.getByRole("button", { name: fr.salle.voucherValidate }),
    );
    await user.type(
      await screen.findByLabelText(fr.scanner.manualLabel),
      "BON123456",
    );
    await user.click(screen.getByRole("button", { name: fr.scanner.submit }));

    await waitFor(() => {
      expect(applyVoucherToOrderAction).toHaveBeenCalledWith({
        orderId: "order-1",
        publicToken: "BON123456",
        expectedVersion: 3,
      });
    });
    expect(onApplied).toHaveBeenCalledTimes(1);
  });

  it("refuse un bon invalide sans fermer le scanner", async () => {
    const user = userEvent.setup();
    vi.mocked(applyVoucherToOrderAction).mockResolvedValue({
      ok: false,
      reason: "VOUCHER_EXPIRED",
    });

    render(
      <VoucherValidatePanel
        orderId="order-1"
        expectedVersion={1}
        onApplied={vi.fn()}
      />,
    );

    await user.click(
      screen.getByRole("button", { name: fr.salle.voucherValidate }),
    );
    await user.type(
      await screen.findByLabelText(fr.scanner.manualLabel),
      "EXPIRE1",
    );
    await user.click(screen.getByRole("button", { name: fr.scanner.submit }));

    expect(
      (await screen.findAllByText(fr.salle.voucherInvalid)).length,
    ).toBeGreaterThan(0);
    expect(
      screen.getByRole("dialog", { name: fr.salle.voucherValidate }),
    ).toBeInTheDocument();
  });
});
