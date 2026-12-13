/** @vitest-environment happy-dom */
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { ClientFooterNav } from "@/components/app/client-footer-nav";
import { fr } from "@/i18n/fr";

describe("ClientFooterNav", () => {
  it("affiche Accueil, Fidélité, Bons et Compte", () => {
    render(<ClientFooterNav active="home" onChange={vi.fn()} />);

    expect(
      screen.getByRole("tab", { name: fr.client.navHome }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("tab", { name: fr.client.navLoyalty }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("tab", { name: fr.client.navVouchers }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("tab", { name: fr.client.navAccount }),
    ).toBeInTheDocument();
  });

  it("sélectionne Fidélité au toucher", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<ClientFooterNav active="home" onChange={onChange} />);

    await user.click(screen.getByRole("tab", { name: fr.client.navLoyalty }));

    expect(onChange).toHaveBeenCalledWith("loyalty");
  });

  it("marque Fidélité comme onglet actif", () => {
    render(<ClientFooterNav active="loyalty" onChange={vi.fn()} />);

    expect(
      screen.getByRole("tab", { name: fr.client.navLoyalty }),
    ).toHaveAttribute("aria-selected", "true");
  });
});
