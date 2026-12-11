/** @vitest-environment happy-dom */
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { Button } from "@/components/ui/button";

describe("exemple UI (Testing Library)", () => {
  it("affiche un bouton", () => {
    render(<Button>Encaisser</Button>);
    expect(
      screen.getByRole("button", { name: "Encaisser" }),
    ).toBeInTheDocument();
  });
});
