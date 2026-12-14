/** @vitest-environment happy-dom */
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { PaymentPad } from "@/components/app/payment-pad";
import { fr } from "@/i18n/fr";

describe("PaymentPad référence", () => {
  it("n’affiche pas d’erreur dès le choix de la carte", async () => {
    const user = userEvent.setup();
    render(<PaymentPad amountDue={1000} onCollect={vi.fn()} />);

    await user.click(screen.getByRole("button", { name: /Carte/ }));

    expect(screen.getByLabelText(fr.caisse.reference)).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("demande la référence seulement au moment d’encaisser", async () => {
    const user = userEvent.setup();
    const onCollect = vi.fn();
    render(<PaymentPad amountDue={1000} onCollect={onCollect} />);

    await user.click(screen.getByRole("button", { name: /MTN MoMo/ }));
    const collect = screen.getByRole("button", { name: fr.caisse.collect });
    expect(collect).toBeEnabled();
    await user.click(collect);

    expect(onCollect).not.toHaveBeenCalled();
    expect(screen.getByRole("alert")).toHaveTextContent(
      fr.caisse.referenceRequired,
    );
  });

  it("conserve la référence saisie après Encaisser", async () => {
    const user = userEvent.setup();
    const onCollect = vi.fn();
    render(<PaymentPad amountDue={1000} onCollect={onCollect} />);

    await user.click(screen.getByRole("button", { name: /Orange Money/ }));
    await user.type(screen.getByLabelText(fr.caisse.reference), "OM-42");
    await user.click(screen.getByRole("button", { name: fr.caisse.collect }));

    expect(onCollect).toHaveBeenCalledWith([
      { method: "ORANGE_MONEY", amount: 1000, reference: "OM-42" },
    ]);
    expect(screen.getByLabelText(fr.caisse.reference)).toHaveValue("OM-42");
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });
});
