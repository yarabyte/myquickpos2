"use client";

import {
  getOfflineDb,
  type CatalogProduct,
  type LocalTable,
} from "@/offline/db";

export type BootstrapResponse = {
  version: string;
  branding: {
    name: string;
    primary: string;
    secondary: string;
    accent: string;
    logoUrl: string | null;
  };
  device: {
    id: string;
    name: string;
    kind: "TABLET" | "POS" | "MANAGER" | "ADMIN";
    stationCode: string;
    ephemeralManagerPinExpiresAt: string | null;
  };
  users: Array<{
    id: string;
    firstName: string;
    lastName: string;
    role: string;
  }>;
  categories: Array<{ id: string; name: string; sortOrder: number }>;
  products: Array<{
    id: string;
    name: string;
    priceTtc: number;
    vatRateBp: number;
    categoryId: string;
    kind: string;
    outlet: string;
    isAvailable: boolean;
    updatedAt: string;
  }>;
  tables: Array<{
    id: string;
    zoneId: string;
    number: number;
    seats: number;
    status: string;
  }>;
  zones: Array<{ id: string; name: string; sortOrder: number }>;
};

export async function fetchAndStoreBootstrap(): Promise<BootstrapResponse | null> {
  const response = await fetch("/api/offline/bootstrap", {
    credentials: "same-origin",
    headers: { Accept: "application/json" },
  });
  if (response.status === 304) {
    return null;
  }
  if (!response.ok) {
    throw new Error("BOOTSTRAP_FAILED");
  }
  const data = (await response.json()) as BootstrapResponse;
  const db = getOfflineDb();
  await db.transaction("rw", db.catalog, db.floorTables, db.meta, async () => {
    await db.catalog.clear();
    await db.floorTables.clear();
    const catalogRows: CatalogProduct[] = data.products.map((p) => ({
      id: p.id,
      name: p.name,
      priceTtc: p.priceTtc,
      vatRateBp: p.vatRateBp,
      categoryId: p.categoryId,
      kind: p.kind,
      outlet: p.outlet,
      isAvailable: p.isAvailable,
      updatedAt: p.updatedAt,
    }));
    await db.catalog.bulkPut(catalogRows);
    const tableRows: LocalTable[] = data.tables.map((t) => ({
      id: t.id,
      zoneId: t.zoneId,
      number: t.number,
      seats: t.seats,
      status: t.status,
    }));
    await db.floorTables.bulkPut(tableRows);
    await db.meta.put({ key: "bootstrapVersion", value: data.version });
    await db.meta.put({ key: "deviceId", value: data.device.id });
    await db.meta.put({ key: "stationCode", value: data.device.stationCode });
    await db.meta.put({
      key: "branding",
      value: JSON.stringify(data.branding),
    });
    await db.meta.put({
      key: "users",
      value: JSON.stringify(data.users),
    });
    await db.meta.put({
      key: "categories",
      value: JSON.stringify(data.categories),
    });
    await db.meta.put({
      key: "zones",
      value: JSON.stringify(data.zones),
    });
  });
  return data;
}

export async function postSyncBatch(body: unknown): Promise<{
  results: import("@/offline/sync-types").SyncOpResult[];
}> {
  const response = await fetch("/api/sync", {
    method: "POST",
    credentials: "same-origin",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json",
    },
    body: JSON.stringify(body),
  });
  if (response.status === 429) {
    throw new Error("RATE_LIMIT");
  }
  if (!response.ok) {
    throw new Error("SYNC_HTTP_" + String(response.status));
  }
  return (await response.json()) as {
    results: import("@/offline/sync-types").SyncOpResult[];
  };
}

export async function nextProvisionalNumber(): Promise<string> {
  const { formatProvisionalNumber } =
    await import("@/offline/provisional-number");
  const db = getOfflineDb();
  const station =
    ((await db.meta.get("stationCode"))?.value as string | undefined) ?? "POS";
  const current =
    Number((await db.meta.get("provisionalSeq"))?.value ?? 0) || 0;
  const next = current + 1;
  await db.meta.put({ key: "provisionalSeq", value: next });
  return formatProvisionalNumber(station, next);
}
