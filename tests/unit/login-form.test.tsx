/** @vitest-environment happy-dom */
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { LoginForm } from "@/components/app/login-form";
import { fr } from "@/i18n/fr";

const requestStaffOtpAction = vi.fn();
const verifyStaffOtpAction = vi.fn();

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
}));

vi.mock("@/app/actions/auth", () => ({
  requestStaffOtpAction: (...args: unknown[]) => requestStaffOtpAction(...args),
  verifyStaffOtpAction: (...args: unknown[]) => verifyStaffOtpAction(...args),
}));

vi.mock("@/app/actions/pin", () => ({
  verifyPinAction: vi.fn(),
}));

describe("LoginForm OTP", () => {
  beforeEach(() => {
    requestStaffOtpAction.mockReset();
    requestStaffOtpAction.mockResolvedValue({ retryAfterSeconds: 60 });
    verifyStaffOtpAction.mockReset();
    verifyStaffOtpAction.mockResolvedValue({
      ok: true,
      role: "ADMIN",
      redirectTo: "/admin",
    });
  });

  it("laisse Recevoir le code cliquable même si le champ paraît rempli sans état React", async () => {
    const user = userEvent.setup();
    render(<LoginForm initialTab="otp" />);

    const button = screen.getByRole("button", { name: fr.login.sendOtp });
    expect(button).toBeEnabled();

    const input = screen.getByLabelText(fr.login.phoneLabel);
    // Autofill navigateur : valeur DOM sans événement React onChange.
    (input as HTMLInputElement).value = "695606060";

    await user.click(button);

    expect(requestStaffOtpAction).toHaveBeenCalledWith({
      phone: "+237695606060",
    });
  });

  it("affiche une erreur si le numéro est invalide", async () => {
    const user = userEvent.setup();
    render(<LoginForm initialTab="otp" />);

    await user.click(screen.getByRole("button", { name: fr.login.sendOtp }));

    expect(screen.getByRole("alert")).toHaveTextContent(fr.login.phoneInvalid);
    expect(requestStaffOtpAction).not.toHaveBeenCalled();
  });

  it("n’envoie le code OTP qu’une fois même si Valider est cliqué après le 6e chiffre", async () => {
    const user = userEvent.setup();
    render(<LoginForm initialTab="otp" />);

    await user.type(screen.getByLabelText(fr.login.phoneLabel), "695606060");
    await user.click(screen.getByRole("button", { name: fr.login.sendOtp }));

    const digits = ["1", "2", "3", "4", "5", "6"];
    for (let i = 0; i < digits.length; i += 1) {
      await user.type(
        screen.getByLabelText(`Chiffre ${i + 1}`),
        digits[i] ?? "",
      );
    }

    const validate = screen.getByRole("button", { name: fr.login.verify });
    if (validate.isConnected) {
      await user.click(validate);
    }

    expect(verifyStaffOtpAction).toHaveBeenCalledTimes(1);
  });
});
