import { expect, test } from "@playwright/test";

test.describe("parcours auth (smoke)", () => {
  test("écran login OTP accessible", async ({ page }) => {
    await page.goto("/login");
    await page.getByRole("tab", { name: "OTP" }).click();
    await expect(page.getByLabel("Téléphone WhatsApp")).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Recevoir le code" }),
    ).toBeVisible();
  });

  test("écran setup accessible si non installé, sinon login", async ({
    page,
  }) => {
    const response = await page.goto("/setup");
    expect(response).not.toBeNull();
    // Soit wizard, soit redirect login
    const url = page.url();
    expect(url.includes("/setup") || url.includes("/login")).toBeTruthy();
  });
});
