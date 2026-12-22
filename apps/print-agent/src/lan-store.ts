import { randomUUID } from "node:crypto";
import { DatabaseSync, type SQLOutputValue } from "node:sqlite";
import type { TicketPayload } from "./escpos.js";

const ID_RE = /^[0-9A-Za-z-]{8,64}$/;

export class HubError extends Error {
  readonly reason: string;

  constructor(reason: string) {
    super(reason);
    this.reason = reason;
  }
}

export type HubProductInput = {
  id: string;
  name: string;
  priceTtc: number;
  vatRateBp: number;
  isAvailable: boolean;
};

export type HubStaffInput = {
  id: string;
  role: string;
  pinHash: string;
  firstName: string;
  lastName: string;
};

export type HubSnapshotInput = {
  restaurantName: string;
  legalName?: string;
  address?: string;
  niu?: string;
  footer?: string;
  vatRateBp: number;
  products: HubProductInput[];
  tables: Array<{ id: string; number: number }>;
  staff: HubStaffInput[];
};

export type HubLineInput = {
  lineId: string;
  productId: string;
  qty: number;
};

export type HubOrderInput = {
  orderId: string;
  deviceId: string;
  waiterId: string;
  tableId: string | null;
  outlet: "SALLE" | "BAR";
  covers: number;
  partyLabel?: string;
  lines: HubLineInput[];
};

export type HubLineView = {
  id: string;
  productId: string;
  name: string;
  qty: number;
  unitPrice: number;
  lineTotal: number;
  vatRateBp: number;
};

export type HubOrderView = {
  id: string;
  tableId: string | null;
  tableNumber: number | null;
  outlet: "SALLE" | "BAR";
  covers: number;
  status: "OPEN" | "SENT" | "PAID";
  deviceId: string;
  waiterId: string;
  waiterName: string | null;
  partyLabel: string | null;
  totalTtc: number;
  provisionalNumber: string | null;
  lines: HubLineView[];
};

export type HubSyncOp = {
  id: string;
  deviceId: string;
  userId: string;
  type: string;
  createdAt: string;
  payload: Record<string, unknown>;
};

type Audience = "tablet" | "cashier";

type LineRow = {
  id: string;
  productId: string;
  name: string;
  qty: number;
  unitPrice: number;
  vatRateBp: number;
  frozen: boolean;
};

function asString(value: SQLOutputValue | undefined, field: string): string {
  if (typeof value !== "string") {
    throw new HubError(`BAD_ROW_${field}`);
  }
  return value;
}

function asInt(value: SQLOutputValue | undefined, field: string): number {
  if (typeof value === "bigint") {
    const n = Number(value);
    if (Number.isSafeInteger(n)) return n;
  }
  if (typeof value === "number" && Number.isInteger(value)) return value;
  throw new HubError(`BAD_ROW_${field}`);
}

function asNullableString(value: SQLOutputValue | undefined): string | null {
  if (value === null || value === undefined) return null;
  if (typeof value !== "string") throw new HubError("BAD_ROW");
  return value;
}

function assertId(value: string, reason = "BAD_REQUEST"): void {
  if (!ID_RE.test(value)) throw new HubError(reason);
}

function assertMoney(value: number): void {
  if (!Number.isInteger(value) || value < 0 || value > 100_000_000) {
    throw new HubError("BAD_REQUEST");
  }
}

function cleanLabel(value: string | undefined): string | null {
  if (value === undefined) return null;
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > 40) throw new HubError("BAD_REQUEST");
  if (/[\u0000-\u001f]/.test(trimmed)) throw new HubError("BAD_REQUEST");
  return trimmed;
}

function ttcToHt(ttc: number, vatRateBp: number): number {
  if (vatRateBp === 0) return ttc;
  return Math.round((ttc * 10_000) / (10_000 + vatRateBp));
}

export class LanStore {
  constructor(private readonly db: DatabaseSync) {
    this.migrate();
  }

  static open(path: string): LanStore {
    const db = new DatabaseSync(path);
    db.exec("PRAGMA foreign_keys = ON");
    if (path !== ":memory:") {
      db.exec("PRAGMA journal_mode = WAL");
    }
    return new LanStore(db);
  }

  close(): void {
    this.db.close();
  }

  private migrate(): void {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS meta (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS products (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        price_ttc INTEGER NOT NULL,
        vat_rate_bp INTEGER NOT NULL,
        is_available INTEGER NOT NULL
      );
      CREATE TABLE IF NOT EXISTS floor_tables (
        id TEXT PRIMARY KEY,
        number INTEGER NOT NULL
      );
      CREATE TABLE IF NOT EXISTS staff (
        id TEXT PRIMARY KEY,
        role TEXT NOT NULL,
        pin_hash TEXT NOT NULL,
        first_name TEXT NOT NULL,
        last_name TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS orders (
        id TEXT PRIMARY KEY,
        table_id TEXT,
        outlet TEXT NOT NULL,
        covers INTEGER NOT NULL,
        waiter_id TEXT NOT NULL,
        device_id TEXT NOT NULL,
        status TEXT NOT NULL,
        party_label TEXT,
        provisional_number TEXT,
        idempotency_key TEXT,
        cash_session_id TEXT,
        paid_amount INTEGER,
        created_at TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS order_lines (
        id TEXT PRIMARY KEY,
        order_id TEXT NOT NULL,
        product_id TEXT NOT NULL,
        name TEXT NOT NULL,
        qty INTEGER NOT NULL,
        unit_price INTEGER NOT NULL,
        vat_rate_bp INTEGER NOT NULL,
        frozen INTEGER NOT NULL DEFAULT 0
      );
      CREATE TABLE IF NOT EXISTS operations (
        id TEXT PRIMARY KEY,
        device_id TEXT NOT NULL,
        user_id TEXT NOT NULL,
        type TEXT NOT NULL,
        entity_id TEXT NOT NULL,
        payload TEXT NOT NULL,
        created_at TEXT NOT NULL,
        status TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS operations_device_status
        ON operations (device_id, status);
    `);
  }

  private tx(fn: () => void): void {
    this.db.exec("BEGIN IMMEDIATE");
    try {
      fn();
      this.db.exec("COMMIT");
    } catch (error) {
      try {
        this.db.exec("ROLLBACK");
      } catch {
        /* rollback is best-effort */
      }
      throw error;
    }
  }

  private metaSet(key: string, value: string | null): void {
    if (value === null || value === "") {
      this.db.prepare("DELETE FROM meta WHERE key = ?").run(key);
      return;
    }
    this.db
      .prepare(
        "INSERT INTO meta (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value",
      )
      .run(key, value);
  }

  private metaGet(key: string): string | null {
    const row = this.db
      .prepare("SELECT value FROM meta WHERE key = ?")
      .get(key);
    if (!row) return null;
    return asString(row.value, "meta");
  }

  replaceSnapshot(input: HubSnapshotInput): void {
    const name = input.restaurantName.trim();
    if (!name || name.length > 80) throw new HubError("BAD_REQUEST");
    if (
      !Number.isInteger(input.vatRateBp) ||
      input.vatRateBp < 0 ||
      input.vatRateBp > 10_000
    ) {
      throw new HubError("BAD_REQUEST");
    }
    if (
      input.products.length > 2000 ||
      input.tables.length > 500 ||
      input.staff.length > 200
    ) {
      throw new HubError("BAD_REQUEST");
    }
    for (const product of input.products) {
      assertId(product.id);
      if (!product.name.trim() || product.name.length > 120)
        throw new HubError("BAD_REQUEST");
      assertMoney(product.priceTtc);
      if (!Number.isInteger(product.vatRateBp) || product.vatRateBp < 0) {
        throw new HubError("BAD_REQUEST");
      }
      if (typeof product.isAvailable !== "boolean")
        throw new HubError("BAD_REQUEST");
    }
    for (const table of input.tables) {
      assertId(table.id);
      if (
        !Number.isInteger(table.number) ||
        table.number < 1 ||
        table.number > 9999
      ) {
        throw new HubError("BAD_REQUEST");
      }
    }
    for (const member of input.staff) {
      assertId(member.id);
      if (!member.role.trim() || member.role.length > 32)
        throw new HubError("BAD_REQUEST");
      if (member.pinHash.length < 10 || member.pinHash.length > 500) {
        throw new HubError("BAD_REQUEST");
      }
      if (!member.firstName.trim() || !member.lastName.trim()) {
        throw new HubError("BAD_REQUEST");
      }
    }

    const optional = (
      value: string | undefined,
      max: number,
    ): string | null => {
      if (value === undefined) return null;
      const trimmed = value.trim();
      if (trimmed.length > max) throw new HubError("BAD_REQUEST");
      return trimmed || null;
    };
    const legalName = optional(input.legalName, 120);
    const address = optional(input.address, 200);
    const niu = optional(input.niu, 40);
    const footer = optional(input.footer, 200);

    this.tx(() => {
      this.metaSet("restaurant_name", name);
      this.metaSet("legal_name", legalName);
      this.metaSet("address", address);
      this.metaSet("niu", niu);
      this.metaSet("footer", footer);
      this.metaSet("vat_rate_bp", String(input.vatRateBp));
      this.db.exec("DELETE FROM products");
      this.db.exec("DELETE FROM floor_tables");
      this.db.exec("DELETE FROM staff");
      const insertProduct = this.db.prepare(
        "INSERT INTO products (id, name, price_ttc, vat_rate_bp, is_available) VALUES (?, ?, ?, ?, ?)",
      );
      for (const product of input.products) {
        insertProduct.run(
          product.id,
          product.name.trim(),
          product.priceTtc,
          product.vatRateBp,
          product.isAvailable ? 1 : 0,
        );
      }
      const insertTable = this.db.prepare(
        "INSERT INTO floor_tables (id, number) VALUES (?, ?)",
      );
      for (const table of input.tables) {
        insertTable.run(table.id, table.number);
      }
      const insertStaff = this.db.prepare(
        "INSERT INTO staff (id, role, pin_hash, first_name, last_name) VALUES (?, ?, ?, ?, ?)",
      );
      for (const member of input.staff) {
        insertStaff.run(
          member.id,
          member.role.trim(),
          member.pinHash,
          member.firstName.trim(),
          member.lastName.trim(),
        );
      }
    });
  }

  upsertOrder(input: HubOrderInput): HubOrderView | null {
    this.assertOrderInput(input);
    let closed = false;
    this.tx(() => {
      const existing = this.db
        .prepare("SELECT status FROM orders WHERE id = ?")
        .get(input.orderId);
      if (existing && asString(existing.status, "status") === "PAID") {
        throw new HubError("ALREADY_PAID");
      }
      if (!existing) {
        this.db
          .prepare(
            `INSERT INTO orders (
              id, table_id, outlet, covers, waiter_id, device_id, status, party_label, created_at
            ) VALUES (?, ?, ?, ?, ?, ?, 'OPEN', ?, ?)`,
          )
          .run(
            input.orderId,
            input.tableId,
            input.outlet,
            input.covers,
            input.waiterId,
            input.deviceId,
            cleanLabel(input.partyLabel),
            new Date().toISOString(),
          );
      } else {
        this.db
          .prepare(
            `UPDATE orders
             SET table_id = ?, outlet = ?, covers = ?, waiter_id = ?, device_id = ?, party_label = ?
             WHERE id = ? AND status != 'PAID'`,
          )
          .run(
            input.tableId,
            input.outlet,
            input.covers,
            input.waiterId,
            input.deviceId,
            cleanLabel(input.partyLabel),
            input.orderId,
          );
      }

      const current = this.lineRows(input.orderId);
      const incoming = new Set(input.lines.map((line) => line.lineId));
      for (const line of current) {
        if (!line.frozen && !incoming.has(line.id)) {
          this.db.prepare("DELETE FROM order_lines WHERE id = ?").run(line.id);
        }
      }
      const byId = new Map(current.map((line) => [line.id, line]));
      const insert = this.db.prepare(
        `INSERT INTO order_lines (
          id, order_id, product_id, name, qty, unit_price, vat_rate_bp, frozen
        ) VALUES (?, ?, ?, ?, ?, ?, ?, 0)`,
      );
      const update = this.db.prepare(
        `UPDATE order_lines
         SET qty = ?, name = ?, unit_price = ?, vat_rate_bp = ?, product_id = ?
         WHERE id = ? AND frozen = 0`,
      );
      for (const line of input.lines) {
        const product = this.product(line.productId);
        const prev = byId.get(line.lineId);
        if (prev?.frozen) continue;
        if (prev) {
          update.run(
            line.qty,
            product.name,
            product.priceTtc,
            product.vatRateBp,
            product.id,
            line.lineId,
          );
        } else {
          insert.run(
            line.lineId,
            input.orderId,
            product.id,
            product.name,
            line.qty,
            product.priceTtc,
            product.vatRateBp,
          );
        }
      }
      const currentOrder = this.orderRow(input.orderId);
      const remaining = this.lineRows(input.orderId);
      if (
        existing &&
        currentOrder?.status === "OPEN" &&
        remaining.length === 0
      ) {
        this.db
          .prepare("DELETE FROM order_lines WHERE order_id = ?")
          .run(input.orderId);
        this.db.prepare("DELETE FROM orders WHERE id = ?").run(input.orderId);
        closed = true;
      }
    });
    if (closed) return null;
    return this.mustView(input.orderId, "tablet");
  }

  sendOrder(orderId: string): HubOrderView {
    assertId(orderId);
    this.tx(() => {
      const order = this.orderRow(orderId);
      if (!order) throw new HubError("NOT_FOUND");
      if (order.status === "PAID") throw new HubError("ALREADY_PAID");
      const lines = this.lineRows(orderId).filter((line) => !line.frozen);
      if (lines.length === 0 && order.status === "OPEN") {
        throw new HubError("EMPTY");
      }
      const now = new Date().toISOString();
      if (!this.hasOp(orderId, "order.create")) {
        this.insertOp({
          deviceId: order.deviceId,
          userId: order.waiterId,
          type: "order.create",
          entityId: orderId,
          createdAt: now,
          payload: {
            orderId,
            tableId: order.tableId,
            outlet: order.outlet,
            covers: order.covers,
            waiterId: order.waiterId,
            ...(order.partyLabel ? { partyLabel: order.partyLabel } : {}),
          },
        });
      }
      for (const line of lines) {
        this.insertOp({
          deviceId: order.deviceId,
          userId: order.waiterId,
          type: "order.addLine",
          entityId: orderId,
          createdAt: now,
          payload: {
            orderId,
            lineId: line.id,
            productId: line.productId,
            qty: line.qty,
            unitPrice: line.unitPrice,
            vatRateBp: line.vatRateBp,
            snapshotAt: now,
          },
        });
        this.db
          .prepare("UPDATE order_lines SET frozen = 1 WHERE id = ?")
          .run(line.id);
      }
      if (lines.length > 0 || !this.hasOp(orderId, "order.send")) {
        if (lines.length > 0) {
          this.insertOp({
            deviceId: order.deviceId,
            userId: order.waiterId,
            type: "order.send",
            entityId: orderId,
            createdAt: now,
            payload: { orderId },
          });
        }
      }
      this.db
        .prepare("UPDATE orders SET status = 'SENT' WHERE id = ?")
        .run(orderId);
    });
    return this.mustView(orderId, "tablet");
  }

  listOrders(audience: Audience, deviceId?: string): HubOrderView[] {
    if (audience === "tablet") {
      if (!deviceId) throw new HubError("BAD_REQUEST");
      assertId(deviceId);
      const rows = this.db
        .prepare(
          `SELECT id FROM orders
           WHERE device_id = ? AND status IN ('OPEN', 'SENT')
           ORDER BY created_at ASC`,
        )
        .all(deviceId);
      return rows.map((row) => this.mustView(asString(row.id, "id"), "tablet"));
    }
    const rows = this.db
      .prepare(
        `SELECT id FROM orders WHERE status = 'SENT' ORDER BY created_at ASC`,
      )
      .all();
    return rows.map((row) => this.mustView(asString(row.id, "id"), "cashier"));
  }

  payCash(input: {
    orderId: string;
    deviceId: string;
    actorId: string;
    cashSessionId: string;
    amount: number;
    idempotencyKey: string;
  }): { order: HubOrderView; ticket: TicketPayload; alreadyPaid: boolean } {
    assertId(input.orderId);
    assertId(input.deviceId);
    assertId(input.actorId);
    assertId(input.cashSessionId);
    assertId(input.idempotencyKey);
    assertMoney(input.amount);
    if (input.amount < 1) throw new HubError("BAD_REQUEST");

    let alreadyPaid = false;
    this.tx(() => {
      const order = this.orderRow(input.orderId);
      if (!order) throw new HubError("NOT_FOUND");
      if (order.status === "OPEN") throw new HubError("NEED_SEND");
      if (order.status === "PAID") {
        if (order.idempotencyKey === input.idempotencyKey) {
          alreadyPaid = true;
          return;
        }
        throw new HubError("ALREADY_PAID");
      }
      const total = this.payableTotal(input.orderId);
      if (input.amount !== total) throw new HubError("PAYMENT_MISMATCH");
      const seq = Number(this.metaGet("provisional_seq") ?? "0") + 1;
      this.metaSet("provisional_seq", String(seq));
      const provisional = `P${String(seq).padStart(6, "0")}`;
      const now = new Date().toISOString();
      this.insertOp({
        deviceId: input.deviceId,
        userId: input.actorId,
        type: "payment.collect",
        entityId: input.orderId,
        createdAt: now,
        payload: {
          orderId: input.orderId,
          idempotencyKey: input.idempotencyKey,
          provisionalNumber: provisional,
          method: "CASH",
          amount: input.amount,
          cashSessionId: input.cashSessionId,
        },
      });
      this.db
        .prepare(
          `UPDATE orders
           SET status = 'PAID',
               provisional_number = ?,
               idempotency_key = ?,
               cash_session_id = ?,
               paid_amount = ?
           WHERE id = ?`,
        )
        .run(
          provisional,
          input.idempotencyKey,
          input.cashSessionId,
          input.amount,
          input.orderId,
        );
    });

    const order = this.mustView(input.orderId, "cashier");
    return { order, ticket: this.ticketFor(order), alreadyPaid };
  }

  listPendingOps(deviceId: string, audience: Audience): HubSyncOp[] {
    assertId(deviceId);
    const types =
      audience === "tablet"
        ? ["order.create", "order.addLine", "order.send"]
        : ["payment.collect"];
    const placeholders = types.map(() => "?").join(", ");
    const rows = this.db
      .prepare(
        `SELECT id, device_id, user_id, type, payload, created_at
         FROM operations
         WHERE device_id = ? AND status = 'pending' AND type IN (${placeholders})
         ORDER BY created_at ASC, id ASC`,
      )
      .all(deviceId, ...types);
    return rows.map((row) => this.opFromRow(row));
  }

  ackOps(deviceId: string, ids: string[], audience: Audience): string[] {
    assertId(deviceId);
    if (ids.length > 50) throw new HubError("BAD_REQUEST");
    const allowed = new Set(
      audience === "tablet"
        ? ["order.create", "order.addLine", "order.send"]
        : ["payment.collect"],
    );
    const acked: string[] = [];
    this.tx(() => {
      const select = this.db.prepare(
        "SELECT type, device_id, status FROM operations WHERE id = ?",
      );
      const update = this.db.prepare(
        "UPDATE operations SET status = 'synced' WHERE id = ? AND status = 'pending'",
      );
      for (const id of ids) {
        assertId(id);
        const row = select.get(id);
        if (!row) continue;
        if (asString(row.device_id, "device") !== deviceId) continue;
        if (asString(row.status, "status") !== "pending") continue;
        if (!allowed.has(asString(row.type, "type"))) continue;
        update.run(id);
        acked.push(id);
      }
    });
    return acked;
  }

  private assertOrderInput(input: HubOrderInput): void {
    assertId(input.orderId);
    assertId(input.deviceId);
    assertId(input.waiterId);
    if (input.tableId !== null) assertId(input.tableId);
    if (input.outlet !== "SALLE" && input.outlet !== "BAR") {
      throw new HubError("BAD_REQUEST");
    }
    if (
      !Number.isInteger(input.covers) ||
      input.covers < 1 ||
      input.covers > 99
    ) {
      throw new HubError("BAD_REQUEST");
    }
    if (input.lines.length > 80) throw new HubError("BAD_REQUEST");
    const seen = new Set<string>();
    for (const line of input.lines) {
      assertId(line.lineId);
      assertId(line.productId);
      if (!Number.isInteger(line.qty) || line.qty < 1 || line.qty > 99) {
        throw new HubError("BAD_REQUEST");
      }
      if (seen.has(line.lineId)) throw new HubError("BAD_REQUEST");
      seen.add(line.lineId);
    }
    cleanLabel(input.partyLabel);
  }

  private product(id: string): {
    id: string;
    name: string;
    priceTtc: number;
    vatRateBp: number;
  } {
    const row = this.db
      .prepare(
        "SELECT id, name, price_ttc, vat_rate_bp, is_available FROM products WHERE id = ?",
      )
      .get(id);
    if (!row) throw new HubError("PRODUCT_UNKNOWN");
    if (asInt(row.is_available, "available") !== 1) {
      throw new HubError("PRODUCT_UNAVAILABLE");
    }
    return {
      id: asString(row.id, "id"),
      name: asString(row.name, "name"),
      priceTtc: asInt(row.price_ttc, "price"),
      vatRateBp: asInt(row.vat_rate_bp, "vat"),
    };
  }

  private orderRow(id: string): {
    status: string;
    deviceId: string;
    waiterId: string;
    tableId: string | null;
    outlet: "SALLE" | "BAR";
    covers: number;
    partyLabel: string | null;
    idempotencyKey: string | null;
  } | null {
    const row = this.db
      .prepare(
        `SELECT status, device_id, waiter_id, table_id, outlet, covers, party_label, idempotency_key
         FROM orders WHERE id = ?`,
      )
      .get(id);
    if (!row) return null;
    const outlet = asString(row.outlet, "outlet");
    if (outlet !== "SALLE" && outlet !== "BAR") throw new HubError("BAD_ROW");
    return {
      status: asString(row.status, "status"),
      deviceId: asString(row.device_id, "device"),
      waiterId: asString(row.waiter_id, "waiter"),
      tableId: asNullableString(row.table_id),
      outlet,
      covers: asInt(row.covers, "covers"),
      partyLabel: asNullableString(row.party_label),
      idempotencyKey: asNullableString(row.idempotency_key),
    };
  }

  private lineRows(orderId: string): LineRow[] {
    const rows = this.db
      .prepare(
        `SELECT id, product_id, name, qty, unit_price, vat_rate_bp, frozen
         FROM order_lines WHERE order_id = ? ORDER BY rowid ASC`,
      )
      .all(orderId);
    return rows.map((row) => ({
      id: asString(row.id, "id"),
      productId: asString(row.product_id, "product"),
      name: asString(row.name, "name"),
      qty: asInt(row.qty, "qty"),
      unitPrice: asInt(row.unit_price, "price"),
      vatRateBp: asInt(row.vat_rate_bp, "vat"),
      frozen: asInt(row.frozen, "frozen") === 1,
    }));
  }

  private payableTotal(orderId: string): number {
    return this.lineRows(orderId)
      .filter((line) => line.frozen)
      .reduce((sum, line) => sum + line.qty * line.unitPrice, 0);
  }

  private hasOp(orderId: string, type: string): boolean {
    const row = this.db
      .prepare(
        "SELECT id FROM operations WHERE entity_id = ? AND type = ? LIMIT 1",
      )
      .get(orderId, type);
    return Boolean(row);
  }

  private insertOp(input: {
    deviceId: string;
    userId: string;
    type: string;
    entityId: string;
    createdAt: string;
    payload: Record<string, unknown>;
  }): void {
    const id = randomUUID();
    const envelope = {
      id,
      deviceId: input.deviceId,
      userId: input.userId,
      type: input.type,
      createdAt: input.createdAt,
      payload: input.payload,
    };
    this.db
      .prepare(
        `INSERT INTO operations (
          id, device_id, user_id, type, entity_id, payload, created_at, status
        ) VALUES (?, ?, ?, ?, ?, ?, ?, 'pending')`,
      )
      .run(
        id,
        input.deviceId,
        input.userId,
        input.type,
        input.entityId,
        JSON.stringify(envelope),
        input.createdAt,
      );
  }

  private opFromRow(row: Record<string, SQLOutputValue>): HubSyncOp {
    const parsed: unknown = JSON.parse(asString(row.payload, "payload"));
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      throw new HubError("BAD_ROW");
    }
    const record = parsed as Record<string, unknown>;
    const payload = record.payload;
    if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
      throw new HubError("BAD_ROW");
    }
    return {
      id: asString(row.id, "id"),
      deviceId: asString(row.device_id, "device"),
      userId: asString(row.user_id, "user"),
      type: asString(row.type, "type"),
      createdAt: asString(row.created_at, "created"),
      payload: payload as Record<string, unknown>,
    };
  }

  private mustView(orderId: string, audience: Audience): HubOrderView {
    const view = this.view(orderId, audience);
    if (!view) throw new HubError("NOT_FOUND");
    return view;
  }

  private view(orderId: string, audience: Audience): HubOrderView | null {
    const row = this.db
      .prepare(
        `SELECT id, table_id, outlet, covers, waiter_id, device_id, status, party_label, provisional_number
         FROM orders WHERE id = ?`,
      )
      .get(orderId);
    if (!row) return null;
    const outlet = asString(row.outlet, "outlet");
    if (outlet !== "SALLE" && outlet !== "BAR") throw new HubError("BAD_ROW");
    const status = asString(row.status, "status");
    if (status !== "OPEN" && status !== "SENT" && status !== "PAID") {
      throw new HubError("BAD_ROW");
    }
    const tableId = asNullableString(row.table_id);
    let tableNumber: number | null = null;
    if (tableId) {
      const table = this.db
        .prepare("SELECT number FROM floor_tables WHERE id = ?")
        .get(tableId);
      tableNumber = table ? asInt(table.number, "number") : null;
    }
    const waiterId = asString(row.waiter_id, "waiter");
    const staff = this.db
      .prepare("SELECT first_name, last_name FROM staff WHERE id = ?")
      .get(waiterId);
    const waiterName = staff
      ? `${asString(staff.first_name, "first")} ${asString(staff.last_name, "last")}`.trim()
      : null;
    const lines = this.lineRows(orderId).filter((line) =>
      audience === "cashier" ? line.frozen : true,
    );
    const totalTtc = lines.reduce(
      (sum, line) => sum + line.qty * line.unitPrice,
      0,
    );
    return {
      id: asString(row.id, "id"),
      tableId,
      tableNumber,
      outlet,
      covers: asInt(row.covers, "covers"),
      status,
      deviceId: asString(row.device_id, "device"),
      waiterId,
      waiterName,
      partyLabel: asNullableString(row.party_label),
      totalTtc,
      provisionalNumber: asNullableString(row.provisional_number),
      lines: lines.map((line) => ({
        id: line.id,
        productId: line.productId,
        name: line.name,
        qty: line.qty,
        unitPrice: line.unitPrice,
        lineTotal: line.qty * line.unitPrice,
        vatRateBp: line.vatRateBp,
      })),
    };
  }

  private ticketFor(order: HubOrderView): TicketPayload {
    let totalHt = 0;
    for (const line of order.lines) {
      totalHt += ttcToHt(line.lineTotal, line.vatRateBp);
    }
    const seq = order.provisionalNumber
      ? Number(order.provisionalNumber.replace(/\D/g, ""))
      : 0;
    const ticket: TicketPayload = {
      restaurantName: this.metaGet("restaurant_name") ?? "MyQuickPOS",
      fiscalNumber: Number.isInteger(seq) ? seq : 0,
      lines: order.lines.map((line) => ({
        qty: line.qty,
        name: line.name,
        unitPrice: line.unitPrice,
        total: line.lineTotal,
      })),
      totalHt,
      totalVat: order.totalTtc - totalHt,
      totalTtc: order.totalTtc,
      payments: [{ method: "ESPECES", amount: order.totalTtc }],
      footer: "PROVISOIRE - numero fiscal a la synchronisation",
    };
    const legalName = this.metaGet("legal_name");
    const address = this.metaGet("address");
    const niu = this.metaGet("niu");
    if (legalName) ticket.legalName = legalName;
    if (address) ticket.address = address;
    if (niu) ticket.niu = niu;
    return ticket;
  }
}
