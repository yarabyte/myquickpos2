import { expect, test } from "@playwright/test";

test.describe("PWA / hors ligne (smoke)", () => {
  test("page /offline accessible", async ({ page }) => {
    await page.goto("/offline");
    await expect(
      page.getByRole("heading", { name: "Hors ligne" }),
    ).toBeVisible();
  });

  test("manifest dynamique exposé", async ({ request }) => {
    const api = await request.get("/api/manifest");
    expect(api.ok()).toBeTruthy();
    const json = (await api.json()) as { display?: string; start_url?: string };
    expect(json.display).toBe("standalone");
    expect(json.start_url).toBe("/login");
  });

  test("raccourci client pointe vers /c", async ({ request, page }) => {
    const api = await request.get("/api/manifest/client");
    expect(api.ok()).toBeTruthy();
    const json = (await api.json()) as { start_url?: string };
    expect(json.start_url).toBe("/c");
    await page.goto("/c");
    await expect(page.locator('link[rel="manifest"]')).toHaveAttribute(
      "href",
      "/api/manifest/client",
    );
  });

  test("raccourci salle pointe vers /salle", async ({ request }) => {
    const api = await request.get("/api/manifest/salle");
    expect(api.ok()).toBeTruthy();
    const json = (await api.json()) as { start_url?: string };
    expect(json.start_url).toBe("/salle");
  });

  test("icône PWA 192 générée", async ({ request }) => {
    const res = await request.get("/api/icons/192");
    expect(res.ok()).toBeTruthy();
    expect(res.headers()["content-type"]).toContain("image/png");
  });

  test("la connexion propose l’installation de l’application", async ({
    page,
  }) => {
    await page.goto("/login");
    await expect(page.getByText("Installer Connexion staff")).toBeVisible();
    await expect(page.locator('link[rel="manifest"]')).toHaveAttribute(
      "href",
      "/api/manifest",
    );
  });
});
