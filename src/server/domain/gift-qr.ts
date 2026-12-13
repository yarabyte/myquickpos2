import QRCode from "qrcode";
import sharp from "sharp";
import { normalizeVoucherDisplayCode } from "@/server/domain/voucher-code";

/**
 * PNG buffer of a gift-accept link for WhatsApp delivery.
 * High contrast, quiet zone, ECC M — readable on phone screenshots.
 * Optional display code is drawn under the QR for manual entry.
 */
export async function buildGiftQrPng(
  link: string,
  displayCode?: string,
): Promise<Buffer> {
  const qr = await QRCode.toBuffer(link, {
    type: "png",
    width: 640,
    margin: 2,
    errorCorrectionLevel: "M",
    color: {
      dark: "#0a0a0a",
      light: "#ffffff",
    },
  });

  const code = displayCode
    ? (normalizeVoucherDisplayCode(displayCode) ?? displayCode.trim())
    : "";
  if (!code) return qr;

  const qrMeta = await sharp(qr).metadata();
  const width = qrMeta.width ?? 640;
  const qrHeight = qrMeta.height ?? 640;
  const band = 88;
  const height = qrHeight + band;
  const label = escapeXml(code);
  const svg = Buffer.from(
    `<svg width="${width}" height="${band}" xmlns="http://www.w3.org/2000/svg">
      <rect width="100%" height="100%" fill="#ffffff"/>
      <text x="50%" y="58%" text-anchor="middle" font-family="ui-monospace, SFMono-Regular, Menlo, monospace" font-size="42" font-weight="700" fill="#0a0a0a">${label}</text>
    </svg>`,
  );

  return sharp({
    create: {
      width,
      height,
      channels: 3,
      background: "#ffffff",
    },
  })
    .composite([
      { input: qr, top: 0, left: 0 },
      { input: svg, top: qrHeight, left: 0 },
    ])
    .png()
    .toBuffer();
}

export function giftQrDataUrl(png: Buffer): string {
  return `data:image/png;base64,${png.toString("base64")}`;
}

function escapeXml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}
