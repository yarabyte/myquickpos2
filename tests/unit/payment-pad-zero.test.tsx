/** @vitest-environment happy-dom */
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { PaymentPad } from "@/components/app/payment-pad";
import { fr } from "@/i18n/fr";

describe("PaymentPad reste à 0", () => {
  it("permet d’encaisser un ticket entièrement couvert par un bon", async () => {
    const user = userEvent.setup();
    const onCollect = vi.fn();
    render(<PaymentPad amountDue={0} onCollect={onCollect} />);

    const collect = screen.getByRole("button", { name: fr.caisse.collect });
    expect(collect).toBeEnabled();
    await user.click(collect);

    expect(onCollect).toHaveBeenCalledWith([]);
  });
});
