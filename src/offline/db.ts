import Dexie, { type EntityTable } from "dexie";

export type CatalogProduct = {
  id: string;
  name: string;
  priceTtc: number;
  vatRateBp: number;
  categoryId: string | null;
  kind: string;
  outlet: string;
  isAvailable: boolean;
  updatedAt: string;
};

export type LocalTable = {
  id: string;
  zoneId: string;
  number: number;
  seats: number;
  status: string;
};

export type RecentCustomer = {
  id: string;
  displayName: string;
  customerNumber: string | null;
  loyaltyBalance: number;
};

export type LocalOrder = {
  id: string;
  tableId: string | null;
  outlet: string;
  covers: number;
  waiterId: string;
  status: string;
  version: number;
  lines: Array<{
    id: string;
    productId: string;
    qty: number;
    unitPrice: number;
    vatRateBp: number;
    status: string;
  }>;
  updatedAt: number;
};

export type LocalOutboxRow = {
  id: string;
  type: string;
  payload: unknown;
  deviceId: string;
  entityId: string;
  createdAt: number;
  attempts: number;
  status: "pending" | "syncing" | "rejected" | "done";
  lastError?: string;
  nextAttemptAt?: number;
  baseVersion?: number;
};

export type OfflineMeta = {
  key: string;
  value: string | number | boolean;
};

class OfflineDatabase extends Dexie {
  catalog!: EntityTable<CatalogProduct, "id">;
  /** Restaurant floor tables — not Dexie's Table[] */
  floorTables!: EntityTable<LocalTable, "id">;
  customersRecent!: EntityTable<RecentCustomer, "id">;
  orders!: EntityTable<LocalOrder, "id">;
  outbox!: EntityTable<LocalOutboxRow, "id">;
  meta!: EntityTable<OfflineMeta, "key">;

  constructor() {
    super("myquickpos-offline");
    this.version(1).stores({
      catalog: "id, categoryId, updatedAt",
      floorTables: "id, zoneId, status",
      customersRecent: "id, customerNumber",
      orders: "id, tableId, status, updatedAt",
      outbox: "id, entityId, status, createdAt, nextAttemptAt",
      meta: "key",
    });
  }
}

let dbSingleton: OfflineDatabase | undefined;

export function getOfflineDb(): OfflineDatabase {
  if (typeof window === "undefined") {
    throw new Error("Offline DB is browser-only");
  }
  if (!dbSingleton) {
    dbSingleton = new OfflineDatabase();
  }
  return dbSingleton;
}

export async function purgeOfflineData(): Promise<void> {
  const db = getOfflineDb();
  await Promise.all([
    db.catalog.clear(),
    db.floorTables.clear(),
    db.customersRecent.clear(),
    db.orders.clear(),
    db.outbox.clear(),
    db.meta.clear(),
  ]);
}
