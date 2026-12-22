import { lanSnapshotAction, relayContextAction } from "@/app/actions/lan-hub";
import type { Money } from "@/lib/money";
import { logger } from "@/lib/logger";
import { getOfflineDb } from "@/offline/db";
import { syncBatchSchema, syncOperationSchema } from "@/offline/sync-types";
import type { PosOrder } from "@/types/pos-ui";
import type { HubOrder, SalleDraft } from "@/lib/lan-relay-logic";
import {
  cashierHubUrl,
  isLocalHubUrl,
  replayPending,
} from "@/lib/lan-relay-logic";

const URL_KEY = "lanHubPublicUrl";
const CASHIER_KEY = "lanHubCashierToken";
const TABLET_KEY = "lanHubTabletToken";
const USER_KEY = "lanActorUserId";
const DEVICE_KEY = "lanActorDeviceId";

export class LanHubError extends Error {
  readonly reason: string;

  constructor(reason: string) {
    super(reason);
    this.name = "LanHubError";
    this.reason = reason;
  }
}

export type LanSettings = {
  publicUrl: string;
  cashierToken: string | null;
  tabletToken: string | null;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

async function metaGet(key: string): Promise<string | null> {
  const row = await getOfflineDb().meta.get(key);
  return typeof row?.value === "string" && row.value ? row.value : null;
}

async function metaSet(key: string, value: string): Promise<void> {
  await getOfflineDb().meta.put({ key, value });
}

export async function loadLanSettings(): Promise<LanSettings | null> {
  const publicUrl = await metaGet(URL_KEY);
  if (!publicUrl || !isLocalHubUrl(publicUrl)) return null;
  return {
    publicUrl,
    cashierToken: await metaGet(CASHIER_KEY),
    tabletToken: await metaGet(TABLET_KEY),
  };
}

export async function saveCashierPair(input: {
  publicUrl: string;
  cashierToken: string;
  tabletToken: string;
}): Promise<void> {
  if (!isLocalHubUrl(input.publicUrl)) throw new LanHubError("BAD_URL");
  if (input.cashierToken.length < 16 || input.tabletToken.length < 16) {
    throw new LanHubError("BAD_TOKEN");
  }
  await metaSet(URL_KEY, input.publicUrl.trim());
  await metaSet(CASHIER_KEY, input.cashierToken.trim());
  await metaSet(TABLET_KEY, input.tabletToken.trim());
}

export async function saveTabletPair(
  url: string,
  token: string,
): Promise<void> {
  if (!isLocalHubUrl(url)) throw new LanHubError("BAD_URL");
  if (token.length < 16 || token.length > 200)
    throw new LanHubError("BAD_TOKEN");
  await metaSet(URL_KEY, url.trim());
  await metaSet(TABLET_KEY, token.trim());
}

export async function saveLanActor(
  userId: string,
  deviceId: string,
): Promise<void> {
  await metaSet(USER_KEY, userId);
  await metaSet(DEVICE_KEY, deviceId);
}

export async function hasTabletHub(): Promise<boolean> {
  const settings = await loadLanSettings();
  return Boolean(settings?.tabletToken);
}

async function loadActor(): Promise<{
  userId: string;
  deviceId: string;
} | null> {
  const userId = await metaGet(USER_KEY);
  const deviceId = await metaGet(DEVICE_KEY);
  if (!userId || !deviceId) return null;
  return { userId, deviceId };
}

async function hubRequest(
  baseUrl: string,
  token: string,
  path: string,
  init: { method: "GET" | "POST"; body?: unknown },
): Promise<unknown> {
  let response: Response;
  try {
    response = await fetch(`${baseUrl}${path}`, {
      method: init.method,
      headers: {
        authorization: `Bearer ${token}`,
        ...(init.body !== undefined
          ? { "content-type": "application/json" }
          : {}),
      },
      ...(init.body !== undefined ? { body: JSON.stringify(init.body) } : {}),
      cache: "no-store",
    });
  } catch {
    throw new LanHubError("UNREACHABLE");
  }
  const json: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const reason =
      isRecord(json) && typeof json.reason === "string"
        ? json.reason
        : "HUB_ERROR";
    throw new LanHubError(reason);
  }
  return json;
}

function readOrder(value: Record<string, unknown>): HubOrder {
  if (typeof value.id !== "string") throw new LanHubError("HUB_ERROR");
  if (value.outlet !== "SALLE" && value.outlet !== "BAR") {
    throw new LanHubError("HUB_ERROR");
  }
  if (
    value.status !== "OPEN" &&
    value.status !== "SENT" &&
    value.status !== "PAID"
  ) {
    throw new LanHubError("HUB_ERROR");
  }
  if (!Array.isArray(value.lines)) throw new LanHubError("HUB_ERROR");
  const lines = value.lines.map((line) => {
    if (!isRecord(line)) throw new LanHubError("HUB_ERROR");
    if (
      typeof line.id !== "string" ||
      typeof line.productId !== "string" ||
      typeof line.name !== "string" ||
      typeof line.qty !== "number" ||
      typeof line.unitPrice !== "number" ||
      typeof line.lineTotal !== "number" ||
      typeof line.vatRateBp !== "number"
    ) {
      throw new LanHubError("HUB_ERROR");
    }
    return {
      id: line.id,
      productId: line.productId,
      name: line.name,
      qty: line.qty,
      unitPrice: line.unitPrice,
      lineTotal: line.lineTotal,
      vatRateBp: line.vatRateBp,
    };
  });
  return {
    id: value.id,
    tableId: typeof value.tableId === "string" ? value.tableId : null,
    tableNumber:
      typeof value.tableNumber === "number" ? value.tableNumber : null,
    outlet: value.outlet,
    covers: typeof value.covers === "number" ? value.covers : 1,
    status: value.status,
    waiterName: typeof value.waiterName === "string" ? value.waiterName : null,
    partyLabel: typeof value.partyLabel === "string" ? value.partyLabel : null,
    totalTtc: typeof value.totalTtc === "number" ? value.totalTtc : 0,
    provisionalNumber:
      typeof value.provisionalNumber === "string"
        ? value.provisionalNumber
        : null,
    lines,
  };
}

function readOrderEnvelope(json: unknown): HubOrder {
  if (!isRecord(json) || !isRecord(json.order)) {
    throw new LanHubError("HUB_ERROR");
  }
  return readOrder(json.order);
}

function readOrderList(json: unknown): HubOrder[] {
  if (!isRecord(json) || !Array.isArray(json.orders)) {
    throw new LanHubError("HUB_ERROR");
  }
  return json.orders.map((order) => {
    if (!isRecord(order)) throw new LanHubError("HUB_ERROR");
    return readOrder(order);
  });
}

async function tabletAuth(): Promise<{
  baseUrl: string;
  token: string;
  deviceId: string;
  userId: string;
}> {
  const settings = await loadLanSettings();
  const actor = await loadActor();
  if (!settings?.tabletToken || !actor) throw new LanHubError("NOT_CONFIGURED");
  return {
    baseUrl: settings.publicUrl,
    token: settings.tabletToken,
    deviceId: actor.deviceId,
    userId: actor.userId,
  };
}

async function cashierAuth(): Promise<{
  baseUrl: string;
  token: string;
  deviceId: string;
  userId: string;
}> {
  const settings = await loadLanSettings();
  const actor = await loadActor();
  if (!settings?.cashierToken || !actor)
    throw new LanHubError("NOT_CONFIGURED");
  return {
    baseUrl: cashierHubUrl(settings.publicUrl),
    token: settings.cashierToken,
    deviceId: actor.deviceId,
    userId: actor.userId,
  };
}

export async function pushSalleDraft(
  draft: SalleDraft,
): Promise<HubOrder | null> {
  const auth = await tabletAuth();
  const json = await hubRequest(auth.baseUrl, auth.token, "/v1/orders", {
    method: "POST",
    body: {
      orderId: draft.orderId,
      deviceId: auth.deviceId,
      waiterId: auth.userId,
      tableId: draft.tableId,
      outlet: draft.outlet,
      covers: draft.covers,
      lines: draft.lines,
      ...(draft.partyLabel ? { partyLabel: draft.partyLabel } : {}),
    },
  });
  if (
    json &&
    typeof json === "object" &&
    "closed" in json &&
    (json as { closed?: unknown }).closed === true
  ) {
    return null;
  }
  return readOrderEnvelope(json);
}

export async function sendHubOrder(orderId: string): Promise<HubOrder> {
  const auth = await tabletAuth();
  const json = await hubRequest(
    auth.baseUrl,
    auth.token,
    `/v1/orders/${encodeURIComponent(orderId)}/send`,
    { method: "POST" },
  );
  return readOrderEnvelope(json);
}

export async function listTabletHubOrders(): Promise<HubOrder[]> {
  const auth = await tabletAuth();
  const json = await hubRequest(
    auth.baseUrl,
    auth.token,
    `/v1/orders?deviceId=${encodeURIComponent(auth.deviceId)}`,
    { method: "GET" },
  );
  return readOrderList(json);
}

export async function listCashierHubOrders(): Promise<HubOrder[]> {
  const auth = await cashierAuth();
  const json = await hubRequest(auth.baseUrl, auth.token, "/v1/orders", {
    method: "GET",
  });
  return readOrderList(json);
}

export async function payHubCash(input: {
  orderId: string;
  cashSessionId: string;
  amount: number;
  idempotencyKey: string;
}): Promise<{ provisionalNumber: string | null; printed: boolean }> {
  const auth = await cashierAuth();
  const json = await hubRequest(
    auth.baseUrl,
    auth.token,
    `/v1/orders/${encodeURIComponent(input.orderId)}/pay`,
    {
      method: "POST",
      body: {
        deviceId: auth.deviceId,
        actorId: auth.userId,
        cashSessionId: input.cashSessionId,
        amount: input.amount,
        idempotencyKey: input.idempotencyKey,
        method: "CASH",
      },
    },
  );
  if (!isRecord(json)) throw new LanHubError("HUB_ERROR");
  return {
    provisionalNumber:
      typeof json.provisionalNumber === "string"
        ? json.provisionalNumber
        : null,
    printed: json.printed === true,
  };
}

export async function pushLanSnapshot(): Promise<void> {
  const settings = await loadLanSettings();
  if (!settings?.cashierToken) return;
  const result = await lanSnapshotAction({});
  if (!result.ok) return;
  await hubRequest(
    cashierHubUrl(settings.publicUrl),
    settings.cashierToken,
    "/v1/snapshot",
    { method: "POST", body: result.snapshot },
  );
}

export async function rememberRelayActor(): Promise<void> {
  try {
    const ctx = await relayContextAction({});
    if (ctx.deviceId) await saveLanActor(ctx.userId, ctx.deviceId);
  } catch {
    /* offline: keep the actor saved earlier */
  }
}

export function hubOrderToPos(order: HubOrder): PosOrder {
  const lineStatus = order.status === "OPEN" ? "DRAFT" : "SENT";
  return {
    id: order.id,
    tableId: order.tableId,
    ...(order.tableNumber != null ? { tableNumber: order.tableNumber } : {}),
    status: order.status,
    version: 1,
    covers: order.covers,
    lines: order.lines.map((line) => ({
      id: line.id,
      productId: line.productId,
      qty: line.qty,
      name: line.name,
      unitPrice: line.unitPrice as Money,
      lineTotal: line.lineTotal as Money,
      status: lineStatus,
    })),
    totalTtc: order.totalTtc as Money,
    outlet: order.outlet,
    hub: true,
    ...(order.waiterName ? { waiterName: order.waiterName } : {}),
    ...(order.partyLabel ? { partyLabel: order.partyLabel } : {}),
  };
}

export async function replayDevice(role: "tablet" | "cashier"): Promise<void> {
  const settings = await loadLanSettings();
  const actor = await loadActor();
  const token =
    role === "cashier" ? settings?.cashierToken : settings?.tabletToken;
  if (!settings || !actor || !token) return;
  const baseUrl =
    role === "cashier" ? cashierHubUrl(settings.publicUrl) : settings.publicUrl;
  const roleQuery = role === "cashier" ? "&role=cashier" : "";
  let json: unknown;
  try {
    json = await hubRequest(
      baseUrl,
      token,
      `/v1/ops?deviceId=${encodeURIComponent(actor.deviceId)}${roleQuery}`,
      { method: "GET" },
    );
  } catch {
    return;
  }
  if (!isRecord(json) || !Array.isArray(json.operations)) return;
  const operations = [];
  for (const op of json.operations) {
    const parsed = syncOperationSchema.safeParse(op);
    if (!parsed.success) {
      logger.warn(
        { reason: "LAN_REPLAY_INVALID" },
        "lan replay skipped an operation",
      );
      continue;
    }
    operations.push(parsed.data);
  }
  if (operations.length === 0) return;
  await replayPending({
    operations,
    postSync: async (chunk) => {
      const body = syncBatchSchema.parse({
        deviceId: actor.deviceId,
        operations: chunk,
      });
      const response = await fetch("/api/sync", {
        method: "POST",
        credentials: "same-origin",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
      });
      const payload: unknown = await response.json().catch(() => null);
      if (
        !response.ok ||
        !isRecord(payload) ||
        !Array.isArray(payload.results)
      ) {
        throw new LanHubError("SYNC_FAILED");
      }
      return payload.results.flatMap((row) => {
        if (
          !isRecord(row) ||
          typeof row.id !== "string" ||
          typeof row.status !== "string"
        ) {
          return [];
        }
        return [{ id: row.id, status: row.status }];
      });
    },
    ack: async (ids) => {
      await hubRequest(
        baseUrl,
        token,
        `/v1/ops/ack?role=${role === "cashier" ? "cashier" : "tablet"}`,
        {
          method: "POST",
          body: { deviceId: actor.deviceId, ids },
        },
      );
    },
  });
}
