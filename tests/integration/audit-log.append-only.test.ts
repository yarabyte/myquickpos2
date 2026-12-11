import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { getTestDatabase, type TestDatabase } from "../helpers/db";

describe("AuditLog append-only", () => {
  let db: TestDatabase;

  beforeAll(async () => {
    db = await getTestDatabase();
  }, 180_000);

  afterAll(async () => {
    await db.stop();
  });

  it("autorise l'INSERT", async () => {
    const row = await db.prisma.auditLog.create({
      data: {
        action: "TEST_INSERT",
        entityType: "Settings",
        entityId: "default",
      },
    });
    expect(row.id).toBeTruthy();
    expect(row.action).toBe("TEST_INSERT");
  });

  it("refuse un UPDATE sur AuditLog", async () => {
    const row = await db.prisma.auditLog.create({
      data: { action: "TEST_UPDATE_TARGET" },
    });

    await expect(
      db.prisma.auditLog.update({
        where: { id: row.id },
        data: { action: "HACKED" },
      }),
    ).rejects.toThrow(/append-only|AuditLog/i);
  });

  it("refuse un DELETE sur AuditLog", async () => {
    const row = await db.prisma.auditLog.create({
      data: { action: "TEST_DELETE_TARGET" },
    });

    await expect(
      db.prisma.auditLog.delete({ where: { id: row.id } }),
    ).rejects.toThrow(/append-only|AuditLog/i);
  });
});
