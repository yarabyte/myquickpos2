import { buildPrintHtml } from "@/server/domain/receipt-html";
import type { PrintInstruction } from "@/server/domain/print-payload";

function waitForTicketImages(doc: Document): Promise<void> {
  const images = [...doc.querySelectorAll("img")];
  if (images.length === 0) {
    return Promise.resolve();
  }
  return Promise.all(
    images.map(
      (img) =>
        new Promise<void>((resolve) => {
          if (img.complete) {
            resolve();
            return;
          }
          const done = () => {
            resolve();
          };
          img.addEventListener("load", done, { once: true });
          img.addEventListener("error", done, { once: true });
        }),
    ),
  ).then(() => undefined);
}

/**
 * Impression navigateur : aucune config locale.
 * Le dialogue système s’ouvre sur l’imprimante déjà installée sur le poste.
 */
export function printInstructionInBrowser(
  instruction: PrintInstruction,
): boolean {
  if (typeof document === "undefined") {
    return false;
  }

  const html = buildPrintHtml(instruction);
  const iframe = document.createElement("iframe");
  iframe.setAttribute("aria-hidden", "true");
  iframe.style.position = "fixed";
  iframe.style.right = "0";
  iframe.style.bottom = "0";
  iframe.style.width = "0";
  iframe.style.height = "0";
  iframe.style.border = "0";
  document.body.appendChild(iframe);

  const frameWindow = iframe.contentWindow;
  const frameDoc = iframe.contentDocument;
  if (!frameWindow || !frameDoc) {
    iframe.remove();
    return false;
  }

  frameDoc.open();
  frameDoc.write(html);
  frameDoc.close();

  let printed = false;
  const printAndCleanup = () => {
    if (printed) return;
    printed = true;
    frameWindow.focus();
    frameWindow.print();
    window.setTimeout(() => {
      iframe.remove();
    }, 1500);
  };

  void waitForTicketImages(frameDoc).then(printAndCleanup);
  window.setTimeout(printAndCleanup, 1200);
  return true;
}
