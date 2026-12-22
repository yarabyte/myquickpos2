import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { syncOperationSchema } from "@/offline/sync-types";
import { replayPending } from "@/lib/lan-relay-logic";
import { decideAccess, startLanHub } from "../../apps/print-agent/src/lan-hub";
import { LanStore } from "../../apps/print-agent/src/lan-store";
import type { TicketPayload } from "../../apps/print-agent/src/escpos";

const CASHIER = "cashier-token-aaaaaaaa";
const TABLET = "tablet-token-bbbbbbbbbb";
const PIN_HASH = "argon2id-pin-hash-secret";
const PRODUCT = "product-buffet1";
const TABLE = "table-number4";
const WAITER = "waiter-user-01";
const TABLET_DEVICE = "tablet-device-01";
const CASHIER_DEVICE = "cashier-device1";
const CASHIER_USER = "cashier-user01";
const SESSION = "cash-session01";

describe("relais local", () => {
  const printed: TicketPayload[] = [];
  const store = LanStore.open(":memory:");
  let port = 0;
  let closeHub: (() => Promise<void>) | undefined;

  beforeAll(async () => {
    const hub = await startLanHub({
      host: "127.0.0.1",
      cashierToken: CASHIER,
      tabletToken: TABLET,
      store,
      quiet: true,
      rateLimitPerMinute: 10_000,
      printTicket: (ticket) => {
        printed.push(ticket);
      },
    });
    port = hub.port;
    closeHub = hub.close;
    const snap = await call("/v1/snapshot", {
      method: "POST",
      token: CASHIER,
      body: {
        restaurantName: "O Jamila",
        vatRateBp: 1925,
        products: [
          {
            id: PRODUCT,
            name: "Buffet'); DROP TABLE orders;--",
            priceTtc: 5000,
            vatRateBp: 1925,
            isAvailable: true,
          },
        ],
        tables: [{ id: TABLE, number: 4 }],
        staff: [
          {
            id: WAITER,
            role: "WAITER",
            pinHash: PIN_HASH,
            firstName: "Awa",
            lastName: "Ndi",
          },
        ],
      },
    });
    expect(snap.status).toBe(200);
  });

  afterAll(async () => {
    await closeHub?.();
    store.close();
  });

  function call(
    path: string,
    init: { method?: string; token?: string; body?: unknown } = {},
  ) {
    return fetch(`http://127.0.0.1:${port}${path}`, {
      method: init.method ?? "GET",
      headers: {
        ...(init.token ? { authorization: `Bearer ${init.token}` } : {}),
        ...(init.body !== undefined
          ? { "content-type": "application/json" }
          : {}),
      },
      ...(init.body !== undefined ? { body: JSON.stringify(init.body) } : {}),
    }).then(async (response) => ({
      status: response.status,
      json: (await response.json()) as Record<string, unknown>,
      headers: response.headers,
    }));
  }

  it("autorise le réseau privé et refuse un jeton tablette sur l’encaissement", async () => {
    const preflight = await fetch(`http://127.0.0.1:${port}/v1/health`, {
      method: "OPTIONS",
      headers: {
        origin: "https://ojamila.com",
        "access-control-request-private-network": "true",
      },
    });
    expect(preflight.headers.get("access-control-allow-private-network")).toBe(
      "true",
    );
    expect(
      decideAccess({
        remoteAddress: "192.168.1.40",
        authorization: `Bearer ${CASHIER}`,
        cashierToken: CASHIER,
        tabletToken: TABLET,
        need: "cashier",
      }),
    ).toBe("FORBIDDEN");

    const orderId = "order-local-0001";
    const lineId = "line-local-00001";
    const body = {
      orderId,
      deviceId: TABLET_DEVICE,
      waiterId: WAITER,
      tableId: TABLE,
      outlet: "SALLE",
      covers: 2,
      lines: [{ lineId, productId: PRODUCT, qty: 1, unitPrice: 1 }],
    };
    const first = await call("/v1/orders", {
      method: "POST",
      token: TABLET,
      body,
    });
    const second = await call("/v1/orders", {
      method: "POST",
      token: TABLET,
      body,
    });
    expect(first.status).toBe(200);
    expect(second.status).toBe(200);
    const order = second.json.order as { lines: Array<{ unitPrice: number }> };
    expect(order.lines).toHaveLength(1);
    expect(order.lines[0]?.unitPrice).toBe(5000);

    const pay = await call(`/v1/orders/${orderId}/pay`, {
      method: "POST",
      token: TABLET,
      body: {
        deviceId: CASHIER_DEVICE,
        actorId: CASHIER_USER,
        cashSessionId: SESSION,
        amount: 5000,
        idempotencyKey: "idem-key-000001",
        method: "CASH",
      },
    });
    expect(pay.status).toBe(403);

    const listed = await call(`/v1/orders?deviceId=${TABLET_DEVICE}`, {
      token: TABLET,
    });
    expect(JSON.stringify(listed.json)).not.toContain(PIN_HASH);

    const sent = await call(`/v1/orders/${orderId}/send`, {
      method: "POST",
      token: TABLET,
    });
    expect(sent.status).toBe(200);
    const again = await call(`/v1/orders/${orderId}/send`, {
      method: "POST",
      token: TABLET,
    });
    expect(again.status).toBe(200);

    const momo = await call(`/v1/orders/${orderId}/pay`, {
      method: "POST",
      token: CASHIER,
      body: {
        deviceId: CASHIER_DEVICE,
        actorId: CASHIER_USER,
        cashSessionId: SESSION,
        amount: 5000,
        idempotencyKey: "idem-key-000001",
        method: "ORANGE_MONEY",
      },
    });
    expect(momo.status).toBe(403);

    const key = "idem-key-000001";
    const paid = await call(`/v1/orders/${orderId}/pay`, {
      method: "POST",
      token: CASHIER,
      body: {
        deviceId: CASHIER_DEVICE,
        actorId: CASHIER_USER,
        cashSessionId: SESSION,
        amount: 5000,
        idempotencyKey: key,
        method: "CASH",
      },
    });
    expect(paid.status).toBe(200);
    expect(paid.json.printed).toBe(true);
    expect(printed).toHaveLength(1);
    expect(printed[0]?.lines[0]?.total).toBe(5000);
    expect(printed[0]?.footer).toContain("PROVISOIRE");

    const replay = await call(`/v1/orders/${orderId}/pay`, {
      method: "POST",
      token: CASHIER,
      body: {
        deviceId: CASHIER_DEVICE,
        actorId: CASHIER_USER,
        cashSessionId: SESSION,
        amount: 5000,
        idempotencyKey: key,
        method: "CASH",
      },
    });
    expect(replay.status).toBe(200);
    expect(replay.json.printed).toBe(false);
    expect(printed).toHaveLength(1);

    const tabletOps = await call(`/v1/ops?deviceId=${TABLET_DEVICE}`, {
      token: TABLET,
    });
    const tabletList = tabletOps.json.operations as unknown[];
    expect(tabletList.length).toBeGreaterThan(0);
    for (const op of tabletList) {
      expect(syncOperationSchema.safeParse(op).success).toBe(true);
      expect((op as { type: string }).type).not.toBe("payment.collect");
    }

    const cashierOps = await call(
      `/v1/ops?deviceId=${CASHIER_DEVICE}&role=cashier`,
      { token: CASHIER },
    );
    const payments = cashierOps.json.operations as Array<{
      id: string;
      type: string;
    }>;
    expect(payments).toHaveLength(1);
    expect(payments[0]?.type).toBe("payment.collect");

    const blocked = await call(`/v1/ops/ack?role=tablet`, {
      method: "POST",
      token: TABLET,
      body: { deviceId: CASHIER_DEVICE, ids: payments.map((op) => op.id) },
    });
    expect(blocked.status).toBe(200);
    const stillThere = await call(
      `/v1/ops?deviceId=${CASHIER_DEVICE}&role=cashier`,
      { token: CASHIER },
    );
    expect(stillThere.json.operations).toHaveLength(1);

    const orders = new Set<string>();
    const paidKeys = new Set<string>();
    const seen = new Set<string>();
    let posts = 0;
    const apply = async (ops: ReadonlyArray<{ id: string }>) => {
      posts += 1;
      return ops.map((op) => {
        const parsed = syncOperationSchema.parse(op);
        if (seen.has(parsed.id)) return { id: parsed.id, status: "duplicate" };
        seen.add(parsed.id);
        if (parsed.type === "order.create") orders.add(parsed.payload.orderId);
        if (parsed.type === "payment.collect") {
          paidKeys.add(parsed.payload.idempotencyKey);
        }
        return { id: parsed.id, status: "applied" };
      });
    };

    await replayPending({
      operations: tabletList as Array<{ id: string }>,
      postSync: apply,
      ack: async (ids) => {
        await call("/v1/ops/ack?role=tablet", {
          method: "POST",
          token: TABLET,
          body: { deviceId: TABLET_DEVICE, ids },
        });
      },
    });
    await replayPending({
      operations: (stillThere.json.operations ?? []) as Array<{ id: string }>,
      postSync: apply,
      ack: async (ids) => {
        await call("/v1/ops/ack?role=cashier", {
          method: "POST",
          token: CASHIER,
          body: { deviceId: CASHIER_DEVICE, ids },
        });
      },
    });

    const tabletLeft = await call(`/v1/ops?deviceId=${TABLET_DEVICE}`, {
      token: TABLET,
    });
    const cashierLeft = await call(
      `/v1/ops?deviceId=${CASHIER_DEVICE}&role=cashier`,
      { token: CASHIER },
    );
    expect(tabletLeft.json.operations).toEqual([]);
    expect(cashierLeft.json.operations).toEqual([]);
    expect(orders.size).toBe(1);
    expect(paidKeys.size).toBe(1);

    posts = 0;
    await replayPending({
      operations: [],
      postSync: apply,
      ack: async () => undefined,
    });
    expect(posts).toBe(0);
    expect(orders.size).toBe(1);
    expect(paidKeys.size).toBe(1);
  });

  it("supprime un groupe local quand sa dernière ligne est retirée", async () => {
    const orderId = "order-empty-0001";
    const lineId = "line-empty-00001";
    const created = await call("/v1/orders", {
      method: "POST",
      token: TABLET,
      body: {
        orderId,
        deviceId: TABLET_DEVICE,
        waiterId: WAITER,
        tableId: TABLE,
        outlet: "SALLE",
        covers: 2,
        lines: [{ lineId, productId: PRODUCT, qty: 1 }],
      },
    });
    expect(created.status).toBe(200);

    const emptied = await call("/v1/orders", {
      method: "POST",
      token: TABLET,
      body: {
        orderId,
        deviceId: TABLET_DEVICE,
        waiterId: WAITER,
        tableId: TABLE,
        outlet: "SALLE",
        covers: 2,
        lines: [],
      },
    });
    expect(emptied.status).toBe(200);
    expect(emptied.json.closed).toBe(true);
    expect(emptied.json.order).toBeNull();

    const listed = await call(`/v1/orders?deviceId=${TABLET_DEVICE}`, {
      token: TABLET,
    });
    const orders = listed.json.orders as Array<{ id: string }>;
    expect(orders.some((order) => order.id === orderId)).toBe(false);
  });
});
