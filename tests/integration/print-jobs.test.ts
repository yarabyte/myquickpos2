import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { v7 as uuidv7 } from "uuid";
import { resetEnvCache } from "@/lib/env";
import { can, Permission, Role } from "@/lib/rbac";
import { PrintJobKind, PrintJobStatus } from "@/server/domain/print-payload";
import { openSession, closeSession } from "@/server/services/cash-session";
import { createCategory, createProduct } from "@/server/services/catalog";
import {
  addOrderLine,
  attachCustomerToOrder,
  openOrder,
  sendOrder,
} from "@/server/services/orders";
import { collectPayment } from "@/server/services/payments";
import {
  ackPrintJob,
  createReportZPrintJob,
  failPrintJob,
  printAddition,
  reprintTicket,
} from "@/server/services/print-jobs";
import { createZone, createTable } from "@/server/services/tables";
import { hashPin } from "@/server/services/pin";
import {
  getTestDatabase,
  resetPosTables,
  type TestDatabase,
} from "../helpers/db";
import { validEnvFixture } from "../helpers/env";

describe("print jobs", () => {
  let db: TestDatabase;
  let cashierId: string;
  let waiterId: string;
  let productId: string;
  let tableId: string;

  beforeAll(async () => {
    for (const [k, v] of Object.entries(validEnvFixture())) {
      process.env[k] = v;
    }
    resetEnvCache();
    db = await getTestDatabase();
  }, 180_000);

  afterAll(async () => {
    await db.stop();
  });

  beforeEach(async () => {
    const p = db.prisma;
    await resetPosTables(p);
    await p.consent.deleteMany();
    await p.customer.deleteMany();
    await p.user.deleteMany();
    await p.settings.upsert({
      where: { id: "default" },
      create: {
        id: "default",
        name: "Restaurant Test",
        legalName: "Test SARL",
        niu: "M1",
        address: "Douala",
        receiptFooter: "Merci",
      },
      update: {
        name: "Restaurant Test",
        legalName: "Test SARL",
        niu: "M1",
        address: "Douala",
        receiptFooter: "Merci",
      },
    });

    const pinHash = await hashPin("1234");
    const cashier = await p.user.create({
      data: {
        phone: "+237600000011",
        firstName: "Caisse",
        lastName: "Print",
        role: "CASHIER",
        pinHash,
      },
    });
    const waiter = await p.user.create({
      data: {
        phone: "+237600000012",
        firstName: "Serveuse",
        lastName: "Print",
        role: "WAITER",
        pinHash,
      },
    });
    cashierId = cashier.id;
    waiterId = waiter.id;

    const zone = await createZone(p, { name: "Z" });
    const table = await createTable(p, {
      zoneId: zone.id,
      number: 1,
      seats: 2,
    });
    tableId = table.id;
    const cat = await createCategory(p, { name: "Buffets" });
    const product = await createProduct(p, {
      categoryId: cat.id,
      name: "Buffet",
      priceTtc: 5000,
      kind: "BUFFET",
    });
    productId = product.id;
  });

  async function paidTicket() {
    const orderId = uuidv7();
    await openOrder(db.prisma, {
      id: orderId,
      tableId,
      outlet: "SALLE",
      covers: 1,
      waiterId,
    });
    await addOrderLine(db.prisma, {
      orderId,
      productId,
      qty: 1,
      expectedVersion: 1,
    });
    await sendOrder(db.prisma, { orderId, expectedVersion: 2 });
    const session = await openSession(db.prisma, {
      openedBy: cashierId,
      openingFloat: 0,
    });
    const result = await collectPayment(db.prisma, {
      orderId,
      cashSessionId: session.id,
      actorId: cashierId,
      payments: [{ method: "CASH", amount: 5000, idempotencyKey: uuidv7() }],
    });
    return { ...result, sessionId: session.id };
  }

  it("RBAC : serveuse ne peut pas reprint", () => {
    expect(
      can(
        { id: waiterId, role: Role.WAITER, isActive: true },
        Permission.TICKET_REPRINT,
      ),
    ).toBe(false);
    expect(
      can(
        { id: cashierId, role: Role.CASHIER, isActive: true },
        Permission.TICKET_REPRINT,
      ),
    ).toBe(true);
  });

  it("RBAC : serveuse ne peut pas encaisser donc pas imprimer l’addition", () => {
    expect(
      can(
        { id: waiterId, role: Role.WAITER, isActive: true },
        Permission.PAYMENT_COLLECT,
      ),
    ).toBe(false);
    expect(
      can(
        { id: cashierId, role: Role.CASHIER, isActive: true },
        Permission.PAYMENT_COLLECT,
      ),
    ).toBe(true);
  });

  it("collectPayment crée un PrintJob RECEIPT avec payload complet", async () => {
    const result = await paidTicket();
    expect(result.print).toBeDefined();
    expect(result.print?.kind).toBe(PrintJobKind.RECEIPT);
    expect(result.print?.openDrawer).toBe(true);
    const payload = result.print?.payload as {
      restaurantName: string;
      lines: unknown[];
      fiscalNumber: number;
      waiterFirstName?: string;
      cashierLastName?: string;
    };
    expect(payload.restaurantName).toBe("Restaurant Test");
    expect(payload.lines.length).toBeGreaterThan(0);
    expect(payload.fiscalNumber).toBe(result.fiscalNumber);
    expect(payload.waiterFirstName).toBe("Serveuse");
    expect(payload.cashierLastName).toBe("Print");

    const printJobId = result.print?.printJobId;
    expect(printJobId).toBeTruthy();
    const job = await db.prisma.printJob.findUnique({
      where: { id: printJobId ?? "" },
    });
    expect(job?.status).toBe(PrintJobStatus.PENDING);
    expect(job?.kind).toBe(PrintJobKind.RECEIPT);
  });

  it("mentionne le client, ses points, la serveuse et la caissière", async () => {
    const customer = await db.prisma.customer.create({
      data: {
        phone: "+237690000099",
        firstName: "Christiane",
        lastName: "KAMPE",
        customerNumber: "MQ-0099",
        loyaltyConsentAt: new Date(),
      },
    });
    const orderId = uuidv7();
    await openOrder(db.prisma, {
      id: orderId,
      tableId,
      outlet: "SALLE",
      covers: 1,
      waiterId,
    });
    await attachCustomerToOrder(db.prisma, {
      orderId,
      customerId: customer.id,
      expectedVersion: 1,
    });
    await addOrderLine(db.prisma, {
      orderId,
      productId,
      qty: 1,
      expectedVersion: 2,
    });
    await sendOrder(db.prisma, { orderId, expectedVersion: 3 });
    const session = await openSession(db.prisma, {
      openedBy: cashierId,
      openingFloat: 0,
    });
    const result = await collectPayment(db.prisma, {
      orderId,
      cashSessionId: session.id,
      actorId: cashierId,
      payments: [{ method: "CASH", amount: 5000, idempotencyKey: uuidv7() }],
    });
    const payload = result.print?.payload as {
      customerName?: string;
      customerNumber?: string;
      loyaltyPoints?: number;
      waiterFirstName?: string;
      cashierLastName?: string;
    };
    expect(payload.customerName).toBe("Christiane KAMPE");
    expect(payload.customerNumber).toBe("MQ-0099");
    expect(payload.loyaltyPoints).toBeGreaterThanOrEqual(0);
    expect(payload.waiterFirstName).toBe("Serveuse");
    expect(payload.cashierLastName).toBe("Print");
  });

  it("reprint crée un job DUPLICATE et écrit l'audit", async () => {
    const result = await paidTicket();
    const reprint = await reprintTicket(db.prisma, {
      ticketId: result.ticketId,
      actorId: cashierId,
    });
    expect(reprint.kind).toBe(PrintJobKind.DUPLICATE);
    expect((reprint.payload as { duplicate?: boolean }).duplicate).toBe(true);
    expect(
      (reprint.payload as { waiterFirstName?: string }).waiterFirstName,
    ).toBe("Serveuse");
    expect(
      (reprint.payload as { cashierLastName?: string }).cashierLastName,
    ).toBe("Print");

    const audits = await db.prisma.auditLog.findMany({
      where: { action: "ticket.reprint", entityId: result.ticketId },
    });
    expect(audits.length).toBe(1);
  });

  it("ack et fail mettent à jour le statut", async () => {
    const result = await paidTicket();
    const jobId = result.print?.printJobId;
    expect(jobId).toBeTruthy();
    if (!jobId) throw new Error("missing printJobId");
    const ack = await ackPrintJob(db.prisma, { printJobId: jobId });
    expect(ack).toEqual({ ok: true });
    const sent = await db.prisma.printJob.findUnique({ where: { id: jobId } });
    expect(sent?.status).toBe(PrintJobStatus.SENT);
    expect(sent?.sentAt).toBeTruthy();

    const again = await ackPrintJob(db.prisma, { printJobId: jobId });
    expect(again).toEqual({ ok: false, reason: "ALREADY_SENT" });

    const reprint = await reprintTicket(db.prisma, {
      ticketId: result.ticketId,
      actorId: cashierId,
    });
    const failed = await failPrintJob(db.prisma, {
      printJobId: reprint.printJobId,
    });
    expect(failed).toEqual({ ok: true });
    const row = await db.prisma.printJob.findUnique({
      where: { id: reprint.printJobId },
    });
    expect(row?.status).toBe(PrintJobStatus.FAILED);
  });

  it("clôture + createReportZPrintJob crée un PrintJob REPORT_Z", async () => {
    const { sessionId } = await paidTicket();
    const closed = await closeSession(db.prisma, {
      sessionId,
      closedBy: cashierId,
      countedCash: 5000,
    });
    const print = await createReportZPrintJob(db.prisma, {
      sessionId: closed.id,
      openedAt: closed.openedAt,
      closedAt: closed.closedAt,
      openingFloat: closed.openingFloat,
      ticketCount: closed.reportZ.ticketCount,
      totalHt: closed.reportZ.totalHt,
      totalVat: closed.reportZ.totalVat,
      totalTtc: closed.reportZ.totalTtc,
      discountTotal: closed.reportZ.discountTotal,
      voidLineCount: closed.reportZ.voidLineCount,
      byMethod: closed.reportZ.byMethod as Record<string, number>,
      expectedCash: closed.reportZ.expectedCash,
      countedCash: closed.countedCash,
      variance: closed.variance,
    });
    expect(print.kind).toBe(PrintJobKind.REPORT_Z);
    const job = await db.prisma.printJob.findUnique({
      where: { id: print.printJobId },
    });
    expect(job?.ticketId).toBeNull();
    expect(job?.kind).toBe(PrintJobKind.REPORT_Z);
    const payload = job?.payload as {
      byMethod?: Record<string, number>;
      openedByName?: string;
      closedByName?: string;
      footer?: string;
    };
    expect(payload.byMethod?.CASH).toBeGreaterThan(0);
    expect(payload.openedByName).toBeTruthy();
    expect(payload.closedByName).toBeTruthy();
    expect(payload.footer).toBeUndefined();
  });

  async function sentOrder() {
    const orderId = uuidv7();
    await openOrder(db.prisma, {
      id: orderId,
      tableId,
      outlet: "SALLE",
      covers: 1,
      waiterId,
    });
    await addOrderLine(db.prisma, {
      orderId,
      productId,
      qty: 1,
      expectedVersion: 1,
    });
    await sendOrder(db.prisma, { orderId, expectedVersion: 2 });
    return orderId;
  }

  it("imprime l’addition d’une commande SENT sans ticket ni paiement", async () => {
    const orderId = await sentOrder();
    const print = await printAddition(db.prisma, {
      orderId,
      actorId: cashierId,
    });

    expect(print.kind).toBe(PrintJobKind.ADDITION);
    expect(print.openDrawer).toBe(false);
    const payload = print.payload as {
      addition?: boolean;
      fiscalNumber?: number;
      payments: unknown[];
      tableLabel?: string;
      totalTtc: number;
    };
    expect(payload.addition).toBe(true);
    expect(payload.fiscalNumber).toBeUndefined();
    expect(payload.payments).toEqual([]);
    expect(payload.tableLabel).toBe("Table 1 · Groupe 1");
    expect(payload.totalTtc).toBe(5000);

    const job = await db.prisma.printJob.findUnique({
      where: { id: print.printJobId },
    });
    expect(job?.kind).toBe(PrintJobKind.ADDITION);
    expect(job?.ticketId).toBeNull();

    expect(await db.prisma.ticket.count()).toBe(0);
    const order = await db.prisma.order.findUnique({ where: { id: orderId } });
    expect(order?.status).toBe("SENT");

    const audits = await db.prisma.auditLog.findMany({
      where: { action: "ticket.addition_printed", entityId: orderId },
    });
    expect(audits).toHaveLength(1);
  });

  it("refuse une addition pour une commande inconnue", async () => {
    await expect(
      printAddition(db.prisma, {
        orderId: uuidv7(),
        actorId: cashierId,
      }),
    ).rejects.toThrow("ORDER_NOT_FOUND");
    expect(await db.prisma.printJob.count()).toBe(0);
    expect(await db.prisma.ticket.count()).toBe(0);
  });

  it("refuse une addition pour une commande déjà payée", async () => {
    const paid = await paidTicket();
    const ticket = await db.prisma.ticket.findUnique({
      where: { id: paid.ticketId },
      select: { orderId: true },
    });
    expect(ticket?.orderId).toBeTruthy();
    await expect(
      printAddition(db.prisma, {
        orderId: ticket?.orderId ?? "",
        actorId: cashierId,
      }),
    ).rejects.toThrow("ORDER_ALREADY_PAID");
    const jobs = await db.prisma.printJob.findMany({
      where: { kind: PrintJobKind.ADDITION },
    });
    expect(jobs).toHaveLength(0);
    const order = await db.prisma.order.findUnique({
      where: { id: ticket?.orderId ?? "" },
    });
    expect(order?.status).toBe("PAID");
  });
});
