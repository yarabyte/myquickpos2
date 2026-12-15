/** Decode a base64 PDF payload into a Blob. */
export function pdfBase64ToBlob(base64: string): Blob {
  const binary = atob(base64);
  const bytes = Uint8Array.from(binary, (ch) => ch.charCodeAt(0));
  return new Blob([bytes], { type: "application/pdf" });
}

/** Create an object URL for embedding / opening a base64 PDF. Caller must revoke. */
export function pdfBase64ToObjectUrl(base64: string): string {
  return URL.createObjectURL(pdfBase64ToBlob(base64));
}

/** Trigger a file download from a base64 PDF. */
export function downloadPdfBase64(base64: string, filename: string): void {
  const url = pdfBase64ToObjectUrl(base64);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}
