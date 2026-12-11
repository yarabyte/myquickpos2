import { expect, test } from "@playwright/test";

test.describe("PWA / hors ligne (smoke)", () => {
  test("page /offline accessible", async ({ page }) => {
    await page.goto("/offline");
    await expect(
      page.getByRole("heading", { name: "Hors ligne" }),
    ).toBeVisible();
  });

  test("manifest dynamique exposé", async ({ request }) => {
    const res = await request.get("/manifest.webmanifest");
    // Next may serve /manifest.webmanifest from app/manifest.ts
    if (res.status() === 404) {
      const api = await request.get("/api/manifest");
      expect(api.ok()).toBeTruthy();
      const json = (await api.json()) as { display?: string };
      expect(json.display).toBe("standalone");
      return;
    }
    expect(res.ok()).toBeTruthy();
    const json = (await res.json()) as { display?: string; icons?: unknown[] };
    expect(json.display).toBe("standalone");
    expect(Array.isArray(json.icons)).toBeTruthy();
  });

  test("icône PWA 192 générée", async ({ request }) => {
    const res = await request.get("/api/icons/192");
    expect(res.ok()).toBeTruthy();
    expect(res.headers()["content-type"]).toContain("image/png");
  });
});
