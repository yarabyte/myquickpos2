import type {
  PrintInstruction,
  ReportZPayload,
  TicketPayload,
} from "@/server/domain/print-payload";

const DEFAULT_WS = "ws://127.0.0.1:9123";
const AUTH_TIMEOUT_MS = 3_000;
const PRINT_TIMEOUT_MS = 8_000;

export type PrintAgentStatus = "unknown" | "ok" | "down";

type AgentResponse = { ok: boolean; error?: string; queued?: boolean };

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("TIMEOUT")), ms);
    promise.then(
      (v) => {
        clearTimeout(timer);
        resolve(v);
      },
      (err: unknown) => {
        clearTimeout(timer);
        reject(err);
      },
    );
  });
}

async function openAuthedSocket(
  wsUrl: string,
  token: string,
): Promise<WebSocket> {
  const socket = new WebSocket(wsUrl);
  await withTimeout(
    new Promise<void>((resolve, reject) => {
      socket.addEventListener("open", () => resolve(), { once: true });
      socket.addEventListener(
        "error",
        () => reject(new Error("CONNECT_FAILED")),
        { once: true },
      );
    }),
    AUTH_TIMEOUT_MS,
  );

  const authResult = await withTimeout(
    new Promise<AgentResponse>((resolve, reject) => {
      const onMessage = (event: MessageEvent) => {
        try {
          resolve(JSON.parse(String(event.data)) as AgentResponse);
        } catch {
          reject(new Error("BAD_JSON"));
        }
      };
      socket.addEventListener("message", onMessage, { once: true });
      socket.send(JSON.stringify({ type: "auth", token }));
    }),
    AUTH_TIMEOUT_MS,
  );

  if (!authResult.ok) {
    socket.close();
    throw new Error("UNAUTHORIZED");
  }
  return socket;
}

async function request(
  socket: WebSocket,
  body: unknown,
): Promise<AgentResponse> {
  return withTimeout(
    new Promise<AgentResponse>((resolve, reject) => {
      const onMessage = (event: MessageEvent) => {
        try {
          resolve(JSON.parse(String(event.data)) as AgentResponse);
        } catch {
          reject(new Error("BAD_JSON"));
        }
      };
      socket.addEventListener("message", onMessage, { once: true });
      socket.send(JSON.stringify(body));
    }),
    PRINT_TIMEOUT_MS,
  );
}

export async function probePrintAgent(
  token: string,
  wsUrl = DEFAULT_WS,
): Promise<PrintAgentStatus> {
  const result = await probePrintAgentDetailed(token, wsUrl);
  return result.status;
}

export async function probePrintAgentDetailed(
  token: string,
  wsUrl = DEFAULT_WS,
): Promise<{ status: PrintAgentStatus; reason?: string }> {
  try {
    const socket = await openAuthedSocket(wsUrl, token);
    socket.close();
    return { status: "ok" };
  } catch (error) {
    const reason = error instanceof Error ? error.message : "UNKNOWN";
    return { status: "down", reason };
  }
}

export async function sendPrintInstruction(
  instruction: PrintInstruction,
  token: string,
  wsUrl = DEFAULT_WS,
): Promise<{ ok: true } | { ok: false; reason: string }> {
  let socket: WebSocket | undefined;
  try {
    socket = await openAuthedSocket(wsUrl, token);
    const payload = instruction.payload as TicketPayload | ReportZPayload;
    const msg =
      instruction.kind === "REPORT_Z"
        ? {
            type: "print",
            reportZ: payload,
            openDrawer: instruction.openDrawer,
          }
        : {
            type: "print",
            ticket: payload,
            openDrawer: instruction.openDrawer,
          };
    const result = await request(socket, msg);
    if (!result.ok) {
      return { ok: false, reason: result.error ?? "PRINT_FAILED" };
    }
    return { ok: true };
  } catch (error) {
    const reason = error instanceof Error ? error.message : "UNKNOWN";
    return { ok: false, reason };
  } finally {
    socket?.close();
  }
}

const META_TOKEN_KEY = "printAgentToken";

export async function storePrintAgentToken(token: string): Promise<void> {
  const { getOfflineDb } = await import("@/offline/db");
  await getOfflineDb().meta.put({ key: META_TOKEN_KEY, value: token });
}

export async function loadPrintAgentToken(): Promise<string | null> {
  try {
    const { getOfflineDb } = await import("@/offline/db");
    const row = await getOfflineDb().meta.get(META_TOKEN_KEY);
    return typeof row?.value === "string" && row.value.length > 0
      ? row.value
      : null;
  } catch {
    return null;
  }
}
