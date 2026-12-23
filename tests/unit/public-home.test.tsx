/** @vitest-environment happy-dom */
import { render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";
import { PublicHome } from "@/components/app/public-home";
import { fr } from "@/i18n/fr";

vi.mock("next/link", () => ({
  default: ({ children, href }: { children: ReactNode; href: string }) => (
    <a href={href}>{children}</a>
  ),
}));

vi.mock("next/image", () => ({
  default: ({ alt }: { alt: string }) => (
    // Test double for next/image in happy-dom.
    // eslint-disable-next-line @next/next/no-img-element
    <img alt={alt} />
  ),
}));

describe("vitrine publique", () => {
  it("affiche le restaurant, le menu et les accès client", () => {
    render(
      <PublicHome
        name="Buffet Douala Demo"
        logoUrl={null}
        address="Akwa, Douala"
        phone="+237690000000"
      />,
    );

    expect(
      screen.getByRole("heading", { name: "Buffet Douala Demo", level: 1 }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { name: fr.home.menuTitle }),
    ).toBeInTheDocument();
    expect(screen.getByText(fr.home.menuEmpty)).toBeInTheDocument();
    expect(
      screen.getAllByRole("link", { name: fr.home.signupCta }).length,
    ).toBeGreaterThan(0);
    expect(
      screen.getByRole("link", { name: fr.home.spaceCta }),
    ).toHaveAttribute("href", "/c");
    expect(screen.getByText("Akwa, Douala")).toBeInTheDocument();
  });
});
