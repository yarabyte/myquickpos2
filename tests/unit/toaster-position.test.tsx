/** @vitest-environment happy-dom */
import { render, screen } from "@testing-library/react";
import { toast } from "sonner";
import { describe, expect, it } from "vitest";
import { ThemeProvider } from "@/components/theme-provider";
import { Toaster } from "@/components/ui/sonner";

describe("Toaster", () => {
  it("affiche les notifications en bas au centre", async () => {
    render(
      <ThemeProvider attribute="class" defaultTheme="light">
        <Toaster />
      </ThemeProvider>,
    );

    toast.success("Enregistré");

    const region = await screen.findByRole("region", {
      name: /Notifications/i,
    });
    const toaster = region.querySelector("[data-sonner-toaster]");
    expect(toaster).toHaveAttribute("data-y-position", "bottom");
    expect(toaster).toHaveAttribute("data-x-position", "center");
  });
});
