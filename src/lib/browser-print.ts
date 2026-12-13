import { buildPrintHtml } from "@/server/domain/receipt-html";
import type { PrintInstruction } from "@/server/domain/print-payload";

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
  frameWindow.focus();
  frameWindow.print();
  window.setTimeout(() => {
    iframe.remove();
  }, 1500);
  return true;
}
