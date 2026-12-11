import { expect, test } from "@playwright/test";

test.describe("espace client /c", () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test("affiche le parcours téléphone", async ({ page }) => {
    await page.goto("/c");
    await expect(
      page.getByRole("heading", { name: /espace client/i }),
    ).toBeVisible();
    await expect(page.getByLabel(/téléphone/i)).toBeVisible();
    await expect(
      page.getByRole("button", { name: /recevoir le code/i }),
    ).toBeVisible();
  });
});
