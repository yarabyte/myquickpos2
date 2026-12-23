/** @vitest-environment happy-dom */
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  QrScanner,
  scanAccepted,
  scanOutcomeMessage,
} from "@/components/app/qr-scanner";
import { fr } from "@/i18n/fr";
import { playScanAcceptedSound, playScanRejectedSound } from "@/lib/ui-sound";

vi.mock("@/lib/ui-sound", () => ({
  playScanAcceptedSound: vi.fn(),
  playScanRejectedSound: vi.fn(),
  unlockUiAudio: vi.fn(),
}));

describe("scanAccepted", () => {
  it("traite void, true et { ok: true } comme un succès", () => {
    expect(scanAccepted(undefined)).toBe(true);
    expect(scanAccepted(true)).toBe(true);
    expect(scanAccepted({ ok: true })).toBe(true);
  });

  it("traite false et { ok: false } comme un refus", () => {
    expect(scanAccepted(false)).toBe(false);
    expect(scanAccepted({ ok: false, message: "nope" })).toBe(false);
  });

  it("extrait le message de refus", () => {
    expect(scanOutcomeMessage({ ok: false, message: "QR invalide" })).toBe(
      "QR invalide",
    );
    expect(scanOutcomeMessage(false)).toBeUndefined();
  });
});

describe("QrScanner", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    Object.defineProperty(navigator, "mediaDevices", {
      configurable: true,
      value: {
        getUserMedia: vi.fn().mockRejectedValue(new Error("denied")),
      },
    });
  });

  it("affiche le viseur, la saisie manuelle et le bouton fermer", async () => {
    render(
      <QrScanner
        title={fr.salle.voucherValidate}
        hint={fr.salle.voucherValidateHint}
        onScan={vi.fn()}
        onClose={vi.fn()}
      />,
    );

    expect(
      screen.getByRole("dialog", { name: fr.salle.voucherValidate }),
    ).toBeInTheDocument();
    expect(screen.getByLabelText(fr.scanner.manualLabel)).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: fr.scanner.close }),
    ).toBeInTheDocument();
    await waitFor(() => {
      expect(screen.getByRole("alert")).toHaveTextContent(
        fr.scanner.cameraDenied,
      );
    });
  });

  it("émet un bip accepté et ferme après un scan valide", async () => {
    const user = userEvent.setup();
    const onScan = vi.fn().mockResolvedValue({ ok: true });
    const onClose = vi.fn();

    render(<QrScanner onScan={onScan} onClose={onClose} />);

    await user.type(screen.getByLabelText(fr.scanner.manualLabel), "BON-OK");
    await user.click(screen.getByRole("button", { name: fr.scanner.submit }));

    await waitFor(() => {
      expect(screen.getAllByText(fr.scanner.accepted).length).toBeGreaterThan(
        0,
      );
    });
    expect(playScanAcceptedSound).toHaveBeenCalledTimes(1);
    expect(playScanRejectedSound).not.toHaveBeenCalled();
    expect(onScan).toHaveBeenCalledWith("BON-OK");

    await waitFor(() => {
      expect(onClose).toHaveBeenCalledTimes(1);
    });
  });

  it("émet un bip refusé et laisse le scanner ouvert", async () => {
    const user = userEvent.setup();
    const onScan = vi
      .fn()
      .mockResolvedValue({ ok: false, message: fr.customers.qrInvalid });
    const onClose = vi.fn();

    render(<QrScanner onScan={onScan} onClose={onClose} />);

    await user.type(screen.getByLabelText(fr.scanner.manualLabel), "BAD-QR");
    await user.click(screen.getByRole("button", { name: fr.scanner.submit }));

    await waitFor(() => {
      expect(screen.getAllByText(fr.scanner.rejected).length).toBeGreaterThan(
        0,
      );
    });
    expect(screen.getAllByText(fr.customers.qrInvalid).length).toBeGreaterThan(
      0,
    );
    expect(playScanRejectedSound).toHaveBeenCalledTimes(1);
    expect(playScanAcceptedSound).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();
    expect(
      screen.getByRole("dialog", { name: fr.scanner.title }),
    ).toBeInTheDocument();
  });
});
