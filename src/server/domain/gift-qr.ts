import QRCode from "qrcode";
import sharp from "sharp";
import { fr } from "@/i18n/fr";
import { pickForeground } from "@/server/domain/branding";
import {
  fitGiftCardFontSize,
  loadGiftCardFont,
  renderGiftCardText,
  wrapGiftCardText,
} from "@/server/domain/gift-card-text";
import { normalizeVoucherDisplayCode } from "@/server/domain/voucher-code";

export type GiftCardBrand = {
  restaurantName?: string;
  primary?: string;
  secondary?: string;
};

const CARD_WIDTH = 720;
const CARD_HEIGHT = 960;
const QR_SIZE = 468;
const DEFAULT_PRIMARY = "#18181b";
const DEFAULT_SECONDARY = "#f4f4f5";
const INK = "#18181b";
const MUTED = "#52525b";
const WHITE = "#ffffff";

/**
 * PNG buffer of a gift-accept link for WhatsApp delivery.
 * High contrast, quiet zone, ECC M — readable on phone screenshots.
 * Optional display code is drawn as vector glyphs so it stays readable
 * even when the host has no system fonts.
 */
export async function buildGiftQrPng(
  link: string,
  displayCode?: string,
  brand?: GiftCardBrand,
): Promise<Buffer> {
  const code = displayCode
    ? (normalizeVoucherDisplayCode(displayCode) ?? displayCode.trim())
    : "";
  const qr = await QRCode.toBuffer(link, {
    type: "png",
    width: code ? QR_SIZE : 640,
    margin: 2,
    errorCorrectionLevel: "M",
    color: {
      dark: code ? INK : "#0a0a0a",
      light: "#ffffff",
    },
  });
  if (!code) return qr;

  const svg = await buildGiftCardSvg(code, brand);
  const card = await sharp(Buffer.from(svg)).png().toBuffer();
  const qrLeft = Math.round((CARD_WIDTH - QR_SIZE) / 2);
  return sharp(card)
    .composite([{ input: qr, top: 196, left: qrLeft }])
    .png()
    .toBuffer();
}

export function giftQrDataUrl(png: Buffer): string {
  return `data:image/png;base64,${png.toString("base64")}`;
}

export function safeGiftCardHex(
  value: string | undefined,
  fallback: string,
): string {
  return value && /^#[0-9A-Fa-f]{6}$/.test(value) ? value : fallback;
}

async function buildGiftCardSvg(
  code: string,
  brand?: GiftCardBrand,
): Promise<string> {
  const [regular, semibold] = await Promise.all([
    loadGiftCardFont("regular"),
    loadGiftCardFont("semibold"),
  ]);

  const primary = safeGiftCardHex(brand?.primary, DEFAULT_PRIMARY);
  const secondary = safeGiftCardHex(brand?.secondary, DEFAULT_SECONDARY);
  const headerFg = pickForeground(primary);
  const restaurant = (brand?.restaurantName ?? "").trim() || fr.appName;
  const nameSize = fitGiftCardFontSize(semibold, restaurant, 620, 28, 18);
  const hintLines = wrapGiftCardText(
    semibold,
    fr.client.giftPresentHint,
    22,
    620,
  );

  const hintStart = 848;
  const hintSvg = hintLines
    .map((line, index) =>
      renderGiftCardText({
        font: semibold,
        text: line,
        x: CARD_WIDTH / 2,
        baseline: hintStart + index * 32,
        size: 22,
        fill: INK,
        anchor: "middle",
      }),
    )
    .join("");

  return `<?xml version="1.0" encoding="UTF-8"?>
<svg width="${CARD_WIDTH}" height="${CARD_HEIGHT}" viewBox="0 0 ${CARD_WIDTH} ${CARD_HEIGHT}" xmlns="http://www.w3.org/2000/svg">
  <rect width="100%" height="100%" fill="${secondary}"/>
  <rect x="20" y="20" width="680" height="920" rx="36" fill="${WHITE}"/>
  <rect x="20" y="20" width="680" height="148" rx="36" fill="${primary}"/>
  <rect x="20" y="120" width="680" height="48" fill="${primary}"/>
  ${renderGiftCardText({
    font: semibold,
    text: restaurant,
    x: CARD_WIDTH / 2,
    baseline: 78,
    size: nameSize,
    fill: headerFg,
    anchor: "middle",
  })}
  ${renderGiftCardText({
    font: semibold,
    text: fr.client.giftCardTitle,
    x: CARD_WIDTH / 2,
    baseline: 128,
    size: 34,
    fill: headerFg,
    anchor: "middle",
  })}
  <rect x="118" y="188" width="${QR_SIZE + 16}" height="${QR_SIZE + 16}" rx="24" fill="${WHITE}" stroke="${secondary}" stroke-width="2"/>
  <rect x="96" y="688" width="528" height="132" rx="24" fill="${secondary}"/>
  ${renderGiftCardText({
    font: regular,
    text: fr.client.voucherCodeLabel,
    x: CARD_WIDTH / 2,
    baseline: 724,
    size: 16,
    fill: MUTED,
    anchor: "middle",
  })}
  ${renderGiftCardText({
    font: semibold,
    text: code,
    x: CARD_WIDTH / 2,
    baseline: 786,
    size: 48,
    fill: INK,
    anchor: "middle",
    tracking: 4,
  })}
  ${hintSvg}
  ${renderGiftCardText({
    font: regular,
    text: fr.client.giftCardValidity,
    x: CARD_WIDTH / 2,
    baseline: 908,
    size: 18,
    fill: MUTED,
    anchor: "middle",
  })}
</svg>`;
}
