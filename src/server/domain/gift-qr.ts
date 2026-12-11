import QRCode from "qrcode";

/**
 * PNG buffer of a gift-accept link for WhatsApp delivery.
 * High contrast, quiet zone, ECC M — readable on phone screenshots.
 */
export async function buildGiftQrPng(link: string): Promise<Buffer> {
  return QRCode.toBuffer(link, {
    type: "png",
    width: 640,
    margin: 2,
    errorCorrectionLevel: "M",
    color: {
      dark: "#0a0a0a",
      light: "#ffffff",
    },
  });
}

export function giftQrDataUrl(png: Buffer): string {
  return `data:image/png;base64,${png.toString("base64")}`;
}
