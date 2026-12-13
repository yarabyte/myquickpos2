import { ackPrintJobAction, failPrintJobAction } from "@/app/actions/print";
import { printInstructionInBrowser } from "@/lib/browser-print";
import {
  loadPrintAgentToken,
  sendPrintInstruction,
} from "@/lib/print-agent-client";
import type { PrintInstruction } from "@/server/domain/print-payload";

export type DispatchPrintResult =
  "printed" | "printed_browser" | "no_token" | "agent_down" | "skipped";

async function fallbackBrowser(
  instruction: PrintInstruction,
): Promise<DispatchPrintResult> {
  const ok = printInstructionInBrowser(instruction);
  if (!ok) {
    await failPrintJobAction({ printJobId: instruction.printJobId }).catch(
      () => undefined,
    );
    return "agent_down";
  }
  await ackPrintJobAction({ printJobId: instruction.printJobId }).catch(
    () => undefined,
  );
  return "printed_browser";
}

/**
 * Essaie l’agent ESC/POS local s’il est configuré, sinon impression navigateur.
 * Never throws — caller shows toast from returned status.
 */
export async function dispatchPrint(
  instruction: PrintInstruction | undefined | null,
): Promise<DispatchPrintResult> {
  if (!instruction) return "skipped";

  const token = await loadPrintAgentToken();
  if (token) {
    const sent = await sendPrintInstruction(instruction, token);
    if (sent.ok) {
      await ackPrintJobAction({ printJobId: instruction.printJobId }).catch(
        () => undefined,
      );
      return "printed";
    }
  }

  return fallbackBrowser(instruction);
}
