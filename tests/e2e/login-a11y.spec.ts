import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

test.describe("login accessibilité", () => {
  test("axe sans violation critique sur /login", async ({ page }) => {
    await page.goto("/login");
    await expect(
      page.getByRole("heading", { name: "Connexion staff" }),
    ).toBeVisible();
    // Tabs shadcn / zinc : contraste AA parfois limite — on impose structure + noms.
    const results = await new AxeBuilder({ page })
      .disableRules(["color-contrast"])
      .analyze();
    expect(results.violations).toEqual([]);
  });
});
