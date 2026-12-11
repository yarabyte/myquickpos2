import { ackPrintJobAction, failPrintJobAction } from "@/app/actions/print";
import {
  loadPrintAgentToken,
  sendPrintInstruction,
} from "@/lib/print-agent-client";
import type { PrintInstruction } from "@/server/domain/print-payload";

/**
 * Send a print instruction to the local agent and ack/fail the PrintJob.
 * Never throws — caller shows toast from returned status.
 */
export async function dispatchPrint(
  instruction: PrintInstruction | undefined | null,
): Promise<"printed" | "no_token" | "agent_down" | "skipped"> {
  if (!instruction) return "skipped";
  const token = await loadPrintAgentToken();
  if (!token) {
    await failPrintJobAction({ printJobId: instruction.printJobId }).catch(
      () => undefined,
    );
    return "no_token";
  }
  const sent = await sendPrintInstruction(instruction, token);
  if (!sent.ok) {
    await failPrintJobAction({ printJobId: instruction.printJobId }).catch(
      () => undefined,
    );
    return "agent_down";
  }
  await ackPrintJobAction({ printJobId: instruction.printJobId }).catch(
    () => undefined,
  );
  return "printed";
}
