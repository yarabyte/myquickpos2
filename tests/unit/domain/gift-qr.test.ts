import { describe, expect, it } from "vitest";
import { buildGiftQrPng, giftQrDataUrl } from "@/server/domain/gift-qr";

describe("gift-qr", () => {
  it("génère un PNG QR non vide pour un lien cadeau", async () => {
    const link = "http://192.168.1.103:3000/c/gift/BlBpVcVggHAiuss3Nf2Ziw";
    const png = await buildGiftQrPng(link);
    expect(png.length).toBeGreaterThan(200);
    // PNG magic bytes
    expect(png.subarray(0, 8)).toEqual(
      Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    );
  }, 20_000);

  it("expose une data URL image/png", async () => {
    const png = await buildGiftQrPng("https://example.com/c/gift/abc");
    const dataUrl = giftQrDataUrl(png);
    expect(dataUrl.startsWith("data:image/png;base64,")).toBe(true);
    expect(dataUrl.length).toBeGreaterThan(100);
  }, 20_000);
});
