import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

test.describe("parcours salle / caisse (smoke)", () => {
  test("login accessible sans violation axe critique", async ({ page }) => {
    await page.goto("/login");
    await expect(
      page.getByRole("heading", { name: /Connexion staff/i }),
    ).toBeVisible();
    const results = await new AxeBuilder({ page }).analyze();
    const critical = results.violations.filter(
      (v) => v.impact === "critical" || v.impact === "serious",
    );
    expect(critical).toEqual([]);
  });

  test("page santé répond", async ({ request }) => {
    const res = await request.get("/api/health");
    expect(res.ok()).toBeTruthy();
  });
});
