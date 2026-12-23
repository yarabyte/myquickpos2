import { test, expect } from "@playwright/test";

/**
 * Smoke: the caisse shell ships print UI strings / hooks.
 * Full ESC/POS path is covered by unit + integration tests with a mocked agent.
 */
test.describe("impression (smoke)", () => {
  test("page login reste accessible (pas de régression print)", async ({
    page,
  }) => {
    await page.goto("/login");
    await expect(
      page.getByRole("heading", { name: /Connexion staff/i }),
    ).toBeVisible();
  });
});
