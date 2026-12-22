import {
  createServer,
  type IncomingMessage,
  type ServerResponse,
} from "node:http";
import type { TicketPayload } from "./escpos.js";
import {
  HubError,
  LanStore,
  type HubLineInput,
  type HubOrderInput,
  type HubSnapshotInput,
} from "./lan-store.js";
import { isLoopback, readBearer, tokensEqual } from "./lan-token.js";

export type AccessNeed = "public" | "tablet" | "cashier";
export type AccessDecision =
  "OK" | "UNAUTHORIZED" | "FORBIDDEN" | "NOT_CONFIGURED";

const BODY_LIMIT = 1_000_000;

export function decideAccess(input: {
  remoteAddress: string | undefined;
  authorization: string | undefined;
  cashierToken: string;
  tabletToken: string;
  need: AccessNeed;
}): AccessDecision {
  if (input.need === "public") return "OK";
  const cashier = input.cashierToken;
  const tablet = input.tabletToken;
  if (!cashier || !tablet || tokensEqual(cashier, tablet)) {
    return "NOT_CONFIGURED";
  }
  const bearer = readBearer(input.authorization);
  if (!bearer) return "UNAUTHORIZED";
  if (input.need === "cashier") {
    if (tokensEqual(bearer, cashier)) {
      return isLoopback(input.remoteAddress) ? "OK" : "FORBIDDEN";
    }
    if (tokensEqual(bearer, tablet)) return "FORBIDDEN";
    return "UNAUTHORIZED";
  }
  return tokensEqual(bearer, tablet) ? "OK" : "UNAUTHORIZED";
}

function safeOrigin(value: string | undefined): string {
  if (!value) return "*";
  if (value.length > 200 || /[\r\n]/.test(value)) return "*";
  if (!/^https?:\/\//.test(value)) return "*";
  return value;
}

function writeJson(
  req: IncomingMessage,
  res: ServerResponse,
  status: number,
  body: unknown,
): void {
  const originHeader = req.headers.origin;
  const origin = safeOrigin(
    typeof originHeader === "string" ? originHeader : undefined,
  );
  const payload = JSON.stringify(body);
  res.writeHead(status, {
    "content-type": "application/json; charset=utf-8",
    "content-length": Buffer.byteLength(payload),
    "cache-control": "no-store",
    "x-content-type-options": "nosniff",
    "referrer-policy": "no-referrer",
    "access-control-allow-origin": origin,
    "access-control-allow-headers": "authorization, content-type",
    "access-control-allow-methods": "GET, POST, OPTIONS",
    "access-control-allow-private-network": "true",
    "access-control-max-age": "600",
    vary: "Origin",
  });
  res.end(payload);
}

function writeEmpty(req: IncomingMessage, res: ServerResponse): void {
  const originHeader = req.headers.origin;
  const origin = safeOrigin(
    typeof originHeader === "string" ? originHeader : undefined,
  );
  res.writeHead(204, {
    "access-control-allow-origin": origin,
    "access-control-allow-headers": "authorization, content-type",
    "access-control-allow-methods": "GET, POST, OPTIONS",
    "access-control-allow-private-network": "true",
    "access-control-max-age": "600",
    vary: "Origin",
  });
  res.end();
}

function readBody(req: IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let size = 0;
    req.on("data", (chunk: Buffer) => {
      size += chunk.length;
      if (size > BODY_LIMIT) {
        reject(new HubError("TOO_LARGE"));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
    req.on("error", reject);
  });
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function requiredString(body: Record<string, unknown>, key: string): string {
  const value = body[key];
  if (typeof value !== "string" || !value.trim())
    throw new HubError("BAD_REQUEST");
  return value.trim();
}

function optionalString(
  body: Record<string, unknown>,
  key: string,
): string | undefined {
  if (!(key in body) || body[key] === undefined || body[key] === null)
    return undefined;
  if (typeof body[key] !== "string") throw new HubError("BAD_REQUEST");
  return body[key];
}

function requiredInt(body: Record<string, unknown>, key: string): number {
  const value = body[key];
  if (typeof value !== "number" || !Number.isInteger(value)) {
    throw new HubError("BAD_REQUEST");
  }
  return value;
}

function requiredBool(body: Record<string, unknown>, key: string): boolean {
  const value = body[key];
  if (typeof value !== "boolean") throw new HubError("BAD_REQUEST");
  return value;
}

function parseSnapshot(body: unknown): HubSnapshotInput {
  if (!isRecord(body)) throw new HubError("BAD_REQUEST");
  if (
    !Array.isArray(body.products) ||
    !Array.isArray(body.tables) ||
    !Array.isArray(body.staff)
  ) {
    throw new HubError("BAD_REQUEST");
  }
  const products = body.products.map((row) => {
    if (!isRecord(row)) throw new HubError("BAD_REQUEST");
    return {
      id: requiredString(row, "id"),
      name: requiredString(row, "name"),
      priceTtc: requiredInt(row, "priceTtc"),
      vatRateBp: requiredInt(row, "vatRateBp"),
      isAvailable: requiredBool(row, "isAvailable"),
    };
  });
  const tables = body.tables.map((row) => {
    if (!isRecord(row)) throw new HubError("BAD_REQUEST");
    return {
      id: requiredString(row, "id"),
      number: requiredInt(row, "number"),
    };
  });
  const staff = body.staff.map((row) => {
    if (!isRecord(row)) throw new HubError("BAD_REQUEST");
    return {
      id: requiredString(row, "id"),
      role: requiredString(row, "role"),
      pinHash: requiredString(row, "pinHash"),
      firstName: requiredString(row, "firstName"),
      lastName: requiredString(row, "lastName"),
    };
  });
  const snapshot: HubSnapshotInput = {
    restaurantName: requiredString(body, "restaurantName"),
    vatRateBp: requiredInt(body, "vatRateBp"),
    products,
    tables,
    staff,
  };
  const legalName = optionalString(body, "legalName");
  const address = optionalString(body, "address");
  const niu = optionalString(body, "niu");
  const footer = optionalString(body, "footer");
  if (legalName) snapshot.legalName = legalName;
  if (address) snapshot.address = address;
  if (niu) snapshot.niu = niu;
  if (footer) snapshot.footer = footer;
  return snapshot;
}

function parseOrder(body: unknown): HubOrderInput {
  if (!isRecord(body)) throw new HubError("BAD_REQUEST");
  if (!Array.isArray(body.lines)) throw new HubError("BAD_REQUEST");
  const tableRaw = body.tableId;
  let tableId: string | null = null;
  if (tableRaw !== null && tableRaw !== undefined) {
    if (typeof tableRaw !== "string") throw new HubError("BAD_REQUEST");
    tableId = tableRaw.trim();
  }
  const outlet = requiredString(body, "outlet");
  if (outlet !== "SALLE" && outlet !== "BAR") throw new HubError("BAD_REQUEST");
  const lines: HubLineInput[] = body.lines.map((row) => {
    if (!isRecord(row)) throw new HubError("BAD_REQUEST");
    return {
      lineId: requiredString(row, "lineId"),
      productId: requiredString(row, "productId"),
      qty: requiredInt(row, "qty"),
    };
  });
  const order: HubOrderInput = {
    orderId: requiredString(body, "orderId"),
    deviceId: requiredString(body, "deviceId"),
    waiterId: requiredString(body, "waiterId"),
    tableId,
    outlet,
    covers: requiredInt(body, "covers"),
    lines,
  };
  const partyLabel = optionalString(body, "partyLabel");
  if (partyLabel) order.partyLabel = partyLabel;
  return order;
}

function statusFor(reason: string): number {
  switch (reason) {
    case "UNAUTHORIZED":
      return 401;
    case "FORBIDDEN":
      return 403;
    case "NOT_FOUND":
      return 404;
    case "NOT_CONFIGURED":
      return 503;
    case "ALREADY_PAID":
    case "NEED_SEND":
    case "PAYMENT_MISMATCH":
      return 409;
    case "TOO_LARGE":
      return 413;
    case "METHOD_NOT_ALLOWED":
      return 403;
    default:
      return 400;
  }
}

function accessStatus(decision: AccessDecision): number | null {
  if (decision === "OK") return null;
  return statusFor(decision);
}

type HubOptions = {
  host?: string;
  port?: number;
  cashierToken: string;
  tabletToken: string;
  store: LanStore;
  printTicket?: (ticket: TicketPayload) => Promise<void> | void;
  rateLimitPerMinute?: number;
  quiet?: boolean;
};

export function startLanHub(options: HubOptions): Promise<{
  port: number;
  close: () => Promise<void>;
}> {
  const host = options.host ?? "0.0.0.0";
  const limit = options.rateLimitPerMinute ?? 300;
  const hits = new Map<string, number[]>();

  const server = createServer((req, res) => {
    void handle(req, res).catch((error: unknown) => {
      const reason = error instanceof HubError ? error.reason : "BAD_REQUEST";
      if (!res.headersSent) {
        writeJson(req, res, statusFor(reason), { ok: false, reason });
      }
    });
  });

  async function handle(
    req: IncomingMessage,
    res: ServerResponse,
  ): Promise<void> {
    if (req.method === "OPTIONS") {
      writeEmpty(req, res);
      return;
    }
    const remote = req.socket.remoteAddress;
    const ip = remote ?? "unknown";
    const now = Date.now();
    const recent = (hits.get(ip) ?? []).filter((stamp) => now - stamp < 60_000);
    if (recent.length >= limit) {
      hits.set(ip, recent);
      writeJson(req, res, 429, { ok: false, reason: "RATE_LIMIT" });
      return;
    }
    recent.push(now);
    hits.set(ip, recent);

    const url = new URL(req.url ?? "/", "http://127.0.0.1");
    const parts = url.pathname.split("/").filter(Boolean);
    const method = req.method ?? "GET";
    const auth =
      typeof req.headers.authorization === "string"
        ? req.headers.authorization
        : undefined;

    if (method === "GET" && url.pathname === "/v1/health") {
      writeJson(req, res, 200, { ok: true });
      return;
    }

    let need: AccessNeed = "tablet";
    if (method === "POST" && url.pathname === "/v1/snapshot") need = "cashier";
    else if (
      method === "GET" &&
      url.pathname === "/v1/orders" &&
      !url.searchParams.get("deviceId")
    ) {
      need = "cashier";
    } else if (method === "GET" && url.pathname === "/v1/orders") {
      need = "tablet";
    } else if (
      parts[0] === "v1" &&
      parts[1] === "orders" &&
      parts[3] === "pay"
    ) {
      need = "cashier";
    } else if (url.pathname === "/v1/ops" || url.pathname === "/v1/ops/ack") {
      need = url.searchParams.get("role") === "cashier" ? "cashier" : "tablet";
    } else if (
      method === "POST" &&
      parts[0] === "v1" &&
      parts[1] === "orders" &&
      parts.length === 2
    ) {
      need = "tablet";
    } else if (parts[3] === "send") {
      need = "tablet";
    } else {
      writeJson(req, res, 404, { ok: false, reason: "NOT_FOUND" });
      return;
    }

    const decision = decideAccess({
      remoteAddress: remote,
      authorization: auth,
      cashierToken: options.cashierToken,
      tabletToken: options.tabletToken,
      need,
    });
    const denied = accessStatus(decision);
    if (denied !== null) {
      writeJson(req, res, denied, { ok: false, reason: decision });
      return;
    }

    if (method === "POST" && url.pathname === "/v1/snapshot") {
      const body = parseSnapshot(await jsonBody(req));
      options.store.replaceSnapshot(body);
      writeJson(req, res, 200, { ok: true });
      return;
    }

    if (
      method === "POST" &&
      parts[0] === "v1" &&
      parts[1] === "orders" &&
      parts.length === 2
    ) {
      const order = options.store.upsertOrder(parseOrder(await jsonBody(req)));
      writeJson(req, res, 200, {
        ok: true,
        closed: order === null,
        order: order ? publicOrder(order) : null,
      });
      return;
    }

    if (method === "POST" && parts[3] === "send" && parts[2]) {
      const order = options.store.sendOrder(decodeURIComponent(parts[2]));
      writeJson(req, res, 200, { ok: true, order: publicOrder(order) });
      return;
    }

    if (method === "GET" && url.pathname === "/v1/orders") {
      const deviceId = url.searchParams.get("deviceId");
      const orders = deviceId
        ? options.store.listOrders("tablet", deviceId)
        : options.store.listOrders("cashier");
      writeJson(req, res, 200, {
        ok: true,
        orders: orders.map(publicOrder),
      });
      return;
    }

    if (method === "POST" && parts[3] === "pay" && parts[2]) {
      const body = await jsonBody(req);
      if (!isRecord(body)) throw new HubError("BAD_REQUEST");
      const methodName = optionalString(body, "method") ?? "CASH";
      if (methodName !== "CASH") throw new HubError("METHOD_NOT_ALLOWED");
      const result = options.store.payCash({
        orderId: decodeURIComponent(parts[2]),
        deviceId: requiredString(body, "deviceId"),
        actorId: requiredString(body, "actorId"),
        cashSessionId: requiredString(body, "cashSessionId"),
        amount: requiredInt(body, "amount"),
        idempotencyKey: requiredString(body, "idempotencyKey"),
      });
      let printed = false;
      if (!result.alreadyPaid && options.printTicket) {
        try {
          await options.printTicket(result.ticket);
          printed = true;
        } catch {
          printed = false;
        }
      }
      writeJson(req, res, 200, {
        ok: true,
        printed,
        provisionalNumber: result.order.provisionalNumber,
        order: publicOrder(result.order),
      });
      return;
    }

    if (method === "GET" && url.pathname === "/v1/ops") {
      const deviceId = url.searchParams.get("deviceId");
      if (!deviceId) throw new HubError("BAD_REQUEST");
      const audience =
        url.searchParams.get("role") === "cashier" ? "cashier" : "tablet";
      const operations = options.store.listPendingOps(deviceId, audience);
      writeJson(req, res, 200, { ok: true, operations });
      return;
    }

    if (method === "POST" && url.pathname === "/v1/ops/ack") {
      const body = await jsonBody(req);
      if (!isRecord(body) || !Array.isArray(body.ids))
        throw new HubError("BAD_REQUEST");
      const ids = body.ids.map((id) => {
        if (typeof id !== "string") throw new HubError("BAD_REQUEST");
        return id;
      });
      const audience =
        url.searchParams.get("role") === "cashier" ? "cashier" : "tablet";
      const acked = options.store.ackOps(
        requiredString(body, "deviceId"),
        ids,
        audience,
      );
      writeJson(req, res, 200, { ok: true, acked });
      return;
    }

    writeJson(req, res, 404, { ok: false, reason: "NOT_FOUND" });
  }

  return new Promise((resolve, reject) => {
    let settled = false;
    server.on("error", (error) => {
      if (!settled) {
        settled = true;
        reject(error);
        return;
      }
      process.stderr.write("lan-hub error\n");
    });
    server.listen(options.port ?? 0, host, () => {
      settled = true;
      const address = server.address();
      const port = typeof address === "object" && address ? address.port : 0;
      if (!options.quiet) {
        process.stdout.write(`lan-hub listening on http://${host}:${port}\n`);
      }
      resolve({
        port,
        close: () =>
          new Promise((done, fail) => {
            server.close((error) => (error ? fail(error) : done()));
          }),
      });
    });
  });
}

async function jsonBody(req: IncomingMessage): Promise<unknown> {
  const raw = await readBody(req);
  if (!raw.trim()) return {};
  try {
    return JSON.parse(raw) as unknown;
  } catch {
    throw new HubError("BAD_JSON");
  }
}

function publicOrder(order: {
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
  lines: Array<{
    id: string;
    productId: string;
    name: string;
    qty: number;
    unitPrice: number;
    lineTotal: number;
    vatRateBp: number;
  }>;
}) {
  return {
    id: order.id,
    tableId: order.tableId,
    tableNumber: order.tableNumber,
    outlet: order.outlet,
    covers: order.covers,
    status: order.status,
    waiterName: order.waiterName,
    partyLabel: order.partyLabel,
    totalTtc: order.totalTtc,
    provisionalNumber: order.provisionalNumber,
    lines: order.lines,
  };
}
