export type HubOrderLine = {
  id: string;
  productId: string;
  name: string;
  qty: number;
  unitPrice: number;
  lineTotal: number;
  vatRateBp: number;
};

export type HubOrder = {
  id: string;
  tableId: string | null;
  tableNumber: number | null;
  outlet: "SALLE" | "BAR";
  covers: number;
  status: "OPEN" | "SENT" | "PAID";
  waiterName: string | null;
  partyLabel: string | null;
  totalTtc: number;
  provisionalNumber: string | null;
  lines: HubOrderLine[];
};

export type SalleDraftLine = {
  lineId: string;
  productId: string;
  qty: number;
};

export type SalleDraft = {
  orderId: string;
  tableId: string | null;
  outlet: "SALLE" | "BAR";
  covers: number;
  partyLabel?: string;
  lines: SalleDraftLine[];
};

export type ReplayResult = {
  id: string;
  status: string;
};

const PRIVATE_HOST =
  /^(10\.\d{1,3}\.\d{1,3}\.\d{1,3}|192\.168\.\d{1,3}\.\d{1,3}|172\.(1[6-9]|2\d|3[0-1])\.\d{1,3}\.\d{1,3})$/;

export function isLocalHubUrl(raw: string): boolean {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return false;
  }
  if (url.username || url.password) return false;
  if (url.protocol !== "http:" && url.protocol !== "https:") return false;
  const host = url.hostname.replace(/^\[|\]$/g, "").toLowerCase();
  if (host === "localhost" || host === "127.0.0.1" || host === "::1") {
    return true;
  }
  if (!PRIVATE_HOST.test(host)) return false;
  const parts = host.split(".").map((part) => Number(part));
  return parts.every((part) => part <= 255);
}

export function cashierHubUrl(publicUrl: string): string {
  const url = new URL(publicUrl);
  const port = url.port || "9130";
  return `http://127.0.0.1:${port}`;
}

export function isNetworkFailure(error: unknown): boolean {
  if (typeof navigator !== "undefined" && navigator.onLine === false) {
    return true;
  }
  if (error instanceof TypeError) return true;
  if (typeof DOMException !== "undefined" && error instanceof DOMException) {
    return error.name === "NetworkError" || error.name === "AbortError";
  }
  if (error instanceof Error) {
    const message = error.message.toLowerCase();
    return (
      message.includes("failed to fetch") ||
      message.includes("network") ||
      message.includes("load failed") ||
      message.includes("timeout") ||
      message.includes("econnrefused") ||
      message.includes("enotfound")
    );
  }
  return false;
}

export function encodePair(url: string, token: string): string {
  return JSON.stringify({ url, token });
}

export function decodePair(raw: string): { url: string; token: string } | null {
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return null;
    }
    const record = parsed as Record<string, unknown>;
    if (typeof record.url !== "string" || typeof record.token !== "string") {
      return null;
    }
    const url = record.url.trim();
    const token = record.token.trim();
    if (!isLocalHubUrl(url) || token.length < 16 || token.length > 200) {
      return null;
    }
    return { url, token };
  } catch {
    return null;
  }
}

export async function performSalleSend(input: {
  forceHub: boolean;
  hubReady: boolean;
  sendToServer: () => Promise<void>;
  sendToHub: () => Promise<void>;
}): Promise<
  | { ok: true; via: "server" | "hub" }
  | { ok: false; reason: "GENERIC" | "NOT_CONFIGURED" | "UNREACHABLE" }
> {
  const runHub = async (): Promise<
    { ok: true; via: "hub" } | { ok: false; reason: "UNREACHABLE" }
  > => {
    try {
      await input.sendToHub();
      return { ok: true, via: "hub" };
    } catch {
      return { ok: false, reason: "UNREACHABLE" };
    }
  };

  if (input.forceHub) {
    if (!input.hubReady) return { ok: false, reason: "NOT_CONFIGURED" };
    return runHub();
  }

  try {
    await input.sendToServer();
    return { ok: true, via: "server" };
  } catch (error) {
    if (!isNetworkFailure(error)) return { ok: false, reason: "GENERIC" };
    if (!input.hubReady) return { ok: false, reason: "NOT_CONFIGURED" };
    return runHub();
  }
}

export async function replayPending<T extends { id: string }>(input: {
  operations: readonly T[];
  postSync: (operations: readonly T[]) => Promise<ReplayResult[]>;
  ack: (ids: string[]) => Promise<void>;
}): Promise<{ acked: string[] }> {
  if (input.operations.length === 0) return { acked: [] };
  const acked: string[] = [];
  for (let index = 0; index < input.operations.length; index += 50) {
    const chunk = input.operations.slice(index, index + 50);
    let results: ReplayResult[];
    try {
      results = await input.postSync(chunk);
    } catch {
      break;
    }
    const done = results
      .filter(
        (result) =>
          result.status === "applied" || result.status === "duplicate",
      )
      .map((result) => result.id);
    if (done.length === 0) break;
    await input.ack(done);
    acked.push(...done);
  }
  return { acked };
}
