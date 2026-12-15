import { describe, expect, it } from "vitest";
import { pdfBase64ToBlob } from "@/lib/pdf-client";

describe("pdf-client", () => {
  it("décode un PDF base64 en Blob application/pdf", () => {
    const bytes = new Uint8Array([0x25, 0x50, 0x44, 0x46]); // %PDF
    let binary = "";
    for (const b of bytes) binary += String.fromCharCode(b);
    const base64 = btoa(binary);

    const blob = pdfBase64ToBlob(base64);
    expect(blob.type).toBe("application/pdf");
    expect(blob.size).toBe(4);
  });

  it("rejette une chaîne base64 invalide", () => {
    expect(() => pdfBase64ToBlob("@@@")).toThrow();
  });
});
