import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

test.describe("page d'accueil publique", () => {
  test("affiche le restaurant et mène à l’inscription client", async ({
    page,
    request,
  }) => {
    const manifest = await request.get("/api/manifest/client");
    expect(manifest.ok()).toBeTruthy();
    const json = (await manifest.json()) as { name?: string };
    const name = json.name?.trim() ?? "";
    expect(name.length).toBeGreaterThan(0);

    await page.goto("/");
    await expect(page.getByRole("heading", { name, level: 1 })).toBeVisible();
    await expect(
      page.getByRole("heading", { name: "Menu du jour", exact: true }),
    ).toBeVisible();
    await expect(
      page.getByText("Le menu du jour sera publié ici."),
    ).toBeVisible();

    await page.getByRole("link", { name: "Créer mon compte" }).first().click();
    await expect(page).toHaveURL(/\/c(?:\?|$)/);
    await expect(page.getByLabel(/téléphone/i)).toBeVisible();
  });

  test("le lien équipe ouvre la connexion staff", async ({ page }) => {
    await page.goto("/");
    await page.getByRole("link", { name: "Espace équipe" }).click();
    await expect(page).toHaveURL(/\/login(?:\?|$)/);
    await expect(
      page.getByRole("heading", { name: "Connexion staff" }),
    ).toBeVisible();
  });

  test("axe sans violation sur l’accueil", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    const results = await new AxeBuilder({ page })
      .disableRules(["color-contrast"])
      .analyze();
    expect(results.violations).toEqual([]);
  });
});
