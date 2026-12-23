import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

test.describe("santé et sécurité", () => {
  test("/api/health répond 200", async ({ request }) => {
    const response = await request.get("/api/health");
    expect(response.status()).toBe(200);
    await expect(response.json()).resolves.toEqual({ status: "ok" });
  });

  test("en-têtes de sécurité présents sur /login", async ({ page }) => {
    const response = await page.goto("/login");
    expect(response).not.toBeNull();
    if (!response) {
      throw new Error("Pas de réponse pour /login");
    }
    expect(response.ok()).toBeTruthy();

    const headers = response.headers();
    expect(headers["content-security-policy"] ?? "").toMatch(/nonce-/);
    expect(headers["x-content-type-options"]).toBe("nosniff");
    expect(headers["referrer-policy"]).toBe("strict-origin-when-cross-origin");
    expect(headers["permissions-policy"] ?? "").toContain("camera=(self)");
    // HSTS / upgrade-insecure-requests only in production builds.
    if (process.env.NODE_ENV === "production") {
      expect(headers["strict-transport-security"] ?? "").toContain("max-age=");
    }

    await expect(
      page.getByRole("heading", { name: "Connexion staff" }),
    ).toBeVisible();

    const accessibility = await new AxeBuilder({ page })
      .disableRules(["color-contrast"])
      .analyze();
    expect(accessibility.violations).toEqual([]);
  });
});
