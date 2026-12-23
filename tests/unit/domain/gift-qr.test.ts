import { describe, expect, it } from "vitest";
import {
  buildGiftQrPng,
  giftQrDataUrl,
  safeGiftCardHex,
} from "@/server/domain/gift-qr";
import {
  fitGiftCardFontSize,
  giftCardTextWidth,
  loadGiftCardFont,
  wrapGiftCardText,
} from "@/server/domain/gift-card-text";

describe("gift-qr", () => {
  it("génère un PNG QR non vide pour un lien cadeau", async () => {
    const link = "http://192.168.1.103:3000/c/gift/BlBpVcVggHAiuss3Nf2Ziw";
    const png = await buildGiftQrPng(link);
    expect(png.length).toBeGreaterThan(200);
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

  it("compose une carte cadeau plus haute que le QR seul", async () => {
    const sharp = (await import("sharp")).default;
    const plain = await buildGiftQrPng("https://example.com/c/gift/abc");
    const withCode = await buildGiftQrPng(
      "https://example.com/c/gift/abc",
      "KGJD-BBGR",
      { restaurantName: "Marina Buffet", primary: "#18181b" },
    );
    const plainMeta = await sharp(plain).metadata();
    const codedMeta = await sharp(withCode).metadata();
    expect(codedMeta.height ?? 0).toBeGreaterThan(plainMeta.height ?? 0);
    expect(codedMeta.width).toBe(720);
    expect(codedMeta.height).toBe(960);
  }, 20_000);

  it("dessine le code en glyphes pleins, pas en cases vides", async () => {
    const sharp = (await import("sharp")).default;
    const png = await buildGiftQrPng(
      "https://example.com/c/gift/abc",
      "KGJD-BBGR",
    );
    const { data, info } = await sharp(png)
      .extract({ left: 140, top: 738, width: 440, height: 70 })
      .greyscale()
      .raw()
      .toBuffer({ resolveWithObject: true });

    let dark = 0;
    for (const value of data) {
      if (value < 80) dark += 1;
    }
    const ratio = dark / (info.width * info.height);
    expect(ratio).toBeGreaterThan(0.04);
    expect(ratio).toBeLessThan(0.45);
  }, 20_000);

  it("ignore une couleur de marque invalide", () => {
    expect(safeGiftCardHex("red", "#18181b")).toBe("#18181b");
    expect(safeGiftCardHex("#2563eb", "#18181b")).toBe("#2563eb");
    expect(safeGiftCardHex(undefined, "#18181b")).toBe("#18181b");
  });
});

describe("gift-card-text", () => {
  it("mesure et coupe un texte trop long", async () => {
    const font = await loadGiftCardFont("semibold");
    const short = giftCardTextWidth(font, "KGJD-BBGR", 48, 4);
    const long = giftCardTextWidth(
      font,
      "Présentez ce code à la serveuse ou au serveur",
      22,
    );
    expect(short).toBeGreaterThan(100);
    expect(long).toBeGreaterThan(short);

    const fitted = fitGiftCardFontSize(
      font,
      "Restaurant Marina Ngo Buffet Douala",
      200,
      28,
      18,
    );
    expect(fitted).toBeLessThan(28);
    expect(fitted).toBeGreaterThanOrEqual(18);

    const lines = wrapGiftCardText(
      font,
      "Présentez ce code à la serveuse ou au serveur",
      22,
      220,
    );
    expect(lines.length).toBeGreaterThan(1);
    expect(wrapGiftCardText(font, "   ", 22, 220)).toEqual([]);
  });
});
