import type { Prisma, PrismaClient } from "@prisma/client";
import { getEnv } from "@/lib/env";
import { logger } from "@/lib/logger";
import { normalizePhone } from "@/lib/phone";
import { assertMoney } from "@/lib/money";
import { buildGiftQrPng, giftQrDataUrl } from "@/server/domain/gift-qr";
import {
  assertCanStartTransfer,
  assertRedeemable,
  transitionVoucher,
  voucherState,
} from "@/server/domain/voucher-fsm";
import {
  addDays,
  generateOpaqueToken,
  hashToken,
  tokenMatches,
} from "@/server/domain/voucher-token";
import { renderTemplate } from "@/server/domain/template-render";
import { WhatsAppPriority } from "@/server/domain/whatsapp-priority";
import type { WhatsAppSender } from "@/server/services/whatsapp";
import { createVoucherPrintJob } from "@/server/services/print-jobs";
import { WasenderClient } from "@/server/services/wasender-client";

type Tx = Prisma.TransactionClient;

function pepper(): string {
  return getEnv().OTP_PEPPER;
}

export async function sellPrepaidVouchers(
  db: PrismaClient,
  input: {
    productId: string;
    quantity: number;
    ownerCustomerId?: string | null;
    cashSessionId: string;
    actorId: string;
    deviceId?: string | null;
    ip?: string | null;
    idempotencyKey: string;
  },
) {
  if (
    !Number.isInteger(input.quantity) ||
    input.quantity < 1 ||
    input.quantity > 50
  ) {
    throw new Error("INVALID_QTY");
  }
  const product = await db.product.findFirst({
    where: { id: input.productId, deletedAt: null, kind: "BUFFET" },
  });
  if (!product) {
    throw new Error("PRODUCT_NOT_FOUND");
  }
  assertMoney(product.priceTtc);

  const settings = await db.settings.findUnique({ where: { id: "default" } });
  const validityDays = settings?.prepaidVoucherValidityDays ?? 90;
  const expiresAt = addDays(new Date(), validityDays);
  const totalTtc = product.priceTtc * input.quantity;

  // Idempotence: reuse if same key already created a purchase marker payment.
  const existingPay = await db.payment.findUnique({
    where: { idempotencyKey: input.idempotencyKey },
  });
  if (existingPay) {
    const vouchers = await db.voucher.findMany({
      where: { purchasedTicketId: existingPay.ticketId },
    });
    return { ticketId: existingPay.ticketId, totalTtc, vouchers };
  }

  return db.$transaction(async (tx) => {
    const session = await tx.cashSession.findUnique({
      where: { id: input.cashSessionId },
    });
    if (!session || session.closedAt) {
      throw new Error("SESSION_CLOSED");
    }

    const orderId = `voucher-sale-${input.idempotencyKey}`;
    await tx.order.create({
      data: {
        id: orderId,
        outlet: "SALLE",
        covers: input.quantity,
        waiterId: input.actorId,
        customerId: input.ownerCustomerId ?? null,
        status: "PAID",
      },
    });

    await tx.orderLine.create({
      data: {
        orderId,
        productId: product.id,
        qty: input.quantity,
        unitPrice: product.priceTtc,
        vatRateBp: product.vatRateBp,
        status: "SENT",
        comment: "Bons prépayés",
      },
    });

    await tx.$executeRaw`SELECT pg_advisory_xact_lock(872364101)`;
    const fiscalRows = await tx.$queryRaw<[{ n: bigint | number }]>`
      SELECT COALESCE(MAX("fiscalNumber"), 0) + 1 AS n FROM "Ticket"
    `;
    const fiscalNumber = Number(fiscalRows[0]?.n);
    const ticket = await tx.ticket.create({
      data: {
        fiscalNumber,
        orderId,
        cashSessionId: input.cashSessionId,
        totalHt: Math.round((totalTtc * 10000) / (10000 + product.vatRateBp)),
        totalVat:
          totalTtc -
          Math.round((totalTtc * 10000) / (10000 + product.vatRateBp)),
        totalTtc,
        vatBreakdown: { [String(product.vatRateBp)]: totalTtc },
      },
    });

    await tx.payment.create({
      data: {
        ticketId: ticket.id,
        orderId,
        method: "CASH",
        amount: totalTtc,
        idempotencyKey: input.idempotencyKey,
      },
    });

    const vouchers = [];
    for (let i = 0; i < input.quantity; i += 1) {
      const publicToken = generateOpaqueToken();
      const code = generateOpaqueToken();
      const v = await tx.voucher.create({
        data: {
          publicToken,
          codeHash: hashToken(code, pepper()),
          kind: "PREPAID",
          productId: product.id,
          status: "ACTIVE",
          ownerCustomerId: input.ownerCustomerId ?? null,
          purchasedTicketId: ticket.id,
          expiresAt,
          priceTtcSnapshot: product.priceTtc,
        },
      });
      vouchers.push({ id: v.id, publicToken: v.publicToken, expiresAt });
    }

    const print = await createVoucherPrintJob(tx, {
      ticketId: ticket.id,
      fiscalNumber,
      productName: product.name,
      quantity: input.quantity,
      unitPrice: product.priceTtc,
      totalTtc,
      totalHt: ticket.totalHt,
      totalVat: ticket.totalVat,
      voucherTokens: vouchers.map((v) => v.publicToken),
    });

    return { ticketId: ticket.id, totalTtc, vouchers, print };
  });
}

export async function reservePrepaidFromClient(
  db: PrismaClient,
  input: {
    customerId: string;
    productId: string;
    quantity: number;
  },
) {
  if (
    !Number.isInteger(input.quantity) ||
    input.quantity < 1 ||
    input.quantity > 10
  ) {
    throw new Error("INVALID_QTY");
  }
  const product = await db.product.findFirst({
    where: {
      id: input.productId,
      deletedAt: null,
      kind: "BUFFET",
      isAvailable: true,
    },
  });
  if (!product) {
    throw new Error("PRODUCT_NOT_FOUND");
  }
  const expiresAt = addDays(new Date(), 2); // 48h reservation
  const created = [];
  for (let i = 0; i < input.quantity; i += 1) {
    const publicToken = generateOpaqueToken();
    const code = generateOpaqueToken();
    const v = await db.voucher.create({
      data: {
        publicToken,
        codeHash: hashToken(code, pepper()),
        kind: "PREPAID",
        productId: product.id,
        status: "PENDING_PAYMENT",
        ownerCustomerId: input.customerId,
        expiresAt,
        priceTtcSnapshot: product.priceTtc,
      },
    });
    created.push({
      id: v.id,
      publicToken: v.publicToken,
      expiresAt,
      priceTtc: product.priceTtc,
    });
  }
  return created;
}

export async function activateReservedVoucherAtCash(
  db: PrismaClient,
  input: {
    publicToken: string;
    cashSessionId: string;
    actorId: string;
    idempotencyKey: string;
  },
) {
  return db.$transaction(async (tx) => {
    const rows = await tx.$queryRaw<Array<{ id: string }>>`
      SELECT id FROM "Voucher" WHERE "publicToken" = ${input.publicToken} FOR UPDATE
    `;
    const row = rows[0];
    if (!row) throw new Error("NOT_FOUND");
    const voucher = await tx.voucher.findUniqueOrThrow({
      where: { id: row.id },
    });
    const effective = voucherState(
      {
        status: voucher.status,
        expiresAt: voucher.expiresAt,
        transferredOnce: voucher.transferredOnce,
      },
      new Date(),
    );
    if (effective === "EXPIRED") {
      await tx.voucher.update({
        where: { id: voucher.id },
        data: { status: "EXPIRED" },
      });
      throw new Error("VOUCHER_EXPIRED");
    }
    if (voucher.status !== "PENDING_PAYMENT") {
      throw new Error("VOUCHER_NOT_PENDING");
    }

    const session = await tx.cashSession.findUnique({
      where: { id: input.cashSessionId },
    });
    if (!session || session.closedAt) throw new Error("SESSION_CLOSED");

    const existing = await tx.payment.findUnique({
      where: { idempotencyKey: input.idempotencyKey },
    });
    if (existing) {
      return { ticketId: existing.ticketId, voucherId: voucher.id };
    }

    const amount = voucher.priceTtcSnapshot;
    const orderId = `voucher-activate-${voucher.id}`;
    await tx.order.create({
      data: {
        id: orderId,
        outlet: "SALLE",
        covers: 1,
        waiterId: input.actorId,
        customerId: voucher.ownerCustomerId,
        status: "PAID",
      },
    });
    await tx.orderLine.create({
      data: {
        orderId,
        productId: voucher.productId,
        qty: 1,
        unitPrice: amount,
        vatRateBp: 1925,
        status: "SENT",
        comment: "Activation bon réservé",
      },
    });
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(872364101)`;
    const fiscalRows = await tx.$queryRaw<[{ n: bigint | number }]>`
      SELECT COALESCE(MAX("fiscalNumber"), 0) + 1 AS n FROM "Ticket"
    `;
    const fiscalNumber = Number(fiscalRows[0]?.n);
    const ticket = await tx.ticket.create({
      data: {
        fiscalNumber,
        orderId,
        cashSessionId: input.cashSessionId,
        totalHt: amount,
        totalVat: 0,
        totalTtc: amount,
        vatBreakdown: {},
      },
    });
    await tx.payment.create({
      data: {
        ticketId: ticket.id,
        orderId,
        method: "CASH",
        amount,
        idempotencyKey: input.idempotencyKey,
        voucherId: voucher.id,
      },
    });
    const settings = await tx.settings.findUnique({ where: { id: "default" } });
    const validity = settings?.prepaidVoucherValidityDays ?? 90;
    await tx.voucher.update({
      where: { id: voucher.id },
      data: {
        status: transitionVoucher("PENDING_PAYMENT", "ACTIVATE"),
        purchasedTicketId: ticket.id,
        expiresAt: addDays(new Date(), validity),
      },
    });
    return { ticketId: ticket.id, voucherId: voucher.id };
  });
}

/** Lock + redeem voucher; returns productId and face value for 0 XAF line. */
export async function redeemVoucherInTx(
  tx: Tx,
  publicToken: string,
  ticketId: string,
  now: Date = new Date(),
): Promise<{ voucherId: string; productId: string; faceValue: number }> {
  const rows = await tx.$queryRaw<Array<{ id: string }>>`
    SELECT id FROM "Voucher" WHERE "publicToken" = ${publicToken} FOR UPDATE
  `;
  const row = rows[0];
  if (!row) throw new Error("VOUCHER_NOT_FOUND");
  const voucher = await tx.voucher.findUniqueOrThrow({ where: { id: row.id } });
  const snap = {
    status: voucher.status,
    expiresAt: voucher.expiresAt,
    transferredOnce: voucher.transferredOnce,
  };
  const effective = voucherState(snap, now);
  if (effective === "EXPIRED" && voucher.status !== "EXPIRED") {
    await tx.voucher.update({
      where: { id: voucher.id },
      data: { status: "EXPIRED" },
    });
  }
  assertRedeemable({ ...snap, status: effective }, now);
  await tx.voucher.update({
    where: { id: voucher.id },
    data: {
      status: transitionVoucher("ACTIVE", "REDEEM"),
      redeemedTicketId: ticketId,
    },
  });
  return {
    voucherId: voucher.id,
    productId: voucher.productId,
    faceValue: voucher.priceTtcSnapshot,
  };
}

async function uploadGiftQr(
  link: string,
  client: WasenderClient = new WasenderClient(),
): Promise<string | null> {
  try {
    const png = await buildGiftQrPng(link);
    const uploaded = await client.uploadMediaBase64(giftQrDataUrl(png));
    if (!uploaded.ok) {
      logger.warn({ err: uploaded.message }, "gift qr upload failed");
      return null;
    }
    return uploaded.publicUrl;
  } catch (error) {
    logger.warn(
      { err: error instanceof Error ? error.message : "ERROR" },
      "gift qr generate failed",
    );
    return null;
  }
}

export async function offerVoucherGift(
  db: PrismaClient,
  sender: WhatsAppSender,
  input: {
    voucherId: string;
    fromCustomerId: string;
    toPhone: string;
    toName?: string;
    message?: string;
  },
  mediaClient: WasenderClient = new WasenderClient(),
) {
  const toPhone = normalizePhone(input.toPhone);
  if (!toPhone) throw new Error("INVALID_PHONE");
  const toName = input.toName?.trim() ?? "";

  const result = await db.$transaction(async (tx) => {
    const rows = await tx.$queryRaw<Array<{ id: string }>>`
      SELECT id FROM "Voucher" WHERE id = ${input.voucherId} FOR UPDATE
    `;
    if (!rows[0]) throw new Error("NOT_FOUND");
    const voucher = await tx.voucher.findUniqueOrThrow({
      where: { id: input.voucherId },
    });
    if (voucher.ownerCustomerId !== input.fromCustomerId) {
      throw new Error("NOT_OWNER");
    }
    assertCanStartTransfer({
      status: voucher.status,
      expiresAt: voucher.expiresAt,
      transferredOnce: voucher.transferredOnce,
    });

    const rawToken = generateOpaqueToken();
    const expiresAt = addDays(new Date(), 7);
    await tx.voucher.update({
      where: { id: voucher.id },
      data: { status: transitionVoucher("ACTIVE", "START_TRANSFER") },
    });
    const transfer = await tx.voucherTransfer.create({
      data: {
        voucherId: voucher.id,
        fromCustomerId: input.fromCustomerId,
        toPhone,
        tokenHash: hashToken(rawToken, pepper()),
        status: "PENDING",
        expiresAt,
      },
    });
    return { transfer, rawToken, voucher };
  });

  const from = await db.customer.findUniqueOrThrow({
    where: { id: input.fromCustomerId },
  });
  const appUrl = getEnv().APP_URL.replace(/\/$/, "");
  const link = `${appUrl}/c/gift/${result.rawToken}`;
  const tmpl = await db.messageTemplate.findUnique({
    where: { key: "voucher.gift" },
  });
  const fromName =
    `${from.firstName ?? ""} ${from.lastName ?? ""}`.trim() || "Un ami";
  const toGreeting = toName ? ` à ${toName}` : "";
  const body = tmpl
    ? renderTemplate(tmpl.body, {
        from: fromName,
        link,
        toGreeting,
        toName,
      })
    : `${fromName} vous offre un bon buffet${toGreeting}. Scannez le QR pour l'accepter (valable 7 jours).`;
  const caption = input.message?.trim()
    ? `${body}\n${input.message.trim()}`
    : body;

  const imageUrl = await uploadGiftQr(link, mediaClient);
  await sender.enqueue({
    phone: toPhone,
    body: imageUrl ? caption : `${caption}\n${link}`,
    priority: WhatsAppPriority.TRANSACTIONAL,
    templateKey: "voucher.gift",
    variables: {
      from: fromName,
      link,
      toGreeting,
      ...(toName ? { toName } : {}),
    },
    ...(imageUrl ? { imageUrl } : {}),
  });

  return {
    transferId: result.transfer.id,
    expiresAt: result.transfer.expiresAt,
  };
}

export async function cancelVoucherGift(
  db: PrismaClient,
  input: { transferId: string; fromCustomerId: string },
) {
  await db.$transaction(async (tx) => {
    const transfer = await tx.voucherTransfer.findUnique({
      where: { id: input.transferId },
    });
    if (!transfer || transfer.fromCustomerId !== input.fromCustomerId) {
      throw new Error("NOT_FOUND");
    }
    if (transfer.status !== "PENDING") {
      throw new Error("TRANSFER_NOT_PENDING");
    }
    await tx.$executeRaw`
      SELECT id FROM "Voucher" WHERE id = ${transfer.voucherId} FOR UPDATE
    `;
    await tx.voucherTransfer.update({
      where: { id: transfer.id },
      data: { status: "CANCELLED" },
    });
    await tx.voucher.update({
      where: { id: transfer.voucherId },
      data: {
        status: transitionVoucher("TRANSFER_PENDING", "CANCEL_TRANSFER"),
      },
    });
  });
}

export async function acceptVoucherGift(
  db: PrismaClient,
  input: {
    rawToken: string;
    acceptorCustomerId: string;
    acceptorPhone: string;
  },
) {
  const phone = normalizePhone(input.acceptorPhone);
  if (!phone) throw new Error("INVALID_PHONE");

  return db.$transaction(async (tx) => {
    const transfers = await tx.voucherTransfer.findMany({
      where: { status: "PENDING" },
    });
    const transfer = transfers.find((t) =>
      tokenMatches(input.rawToken, t.tokenHash, pepper()),
    );
    if (!transfer) throw new Error("NOT_FOUND");
    if (transfer.toPhone !== phone) {
      throw new Error("PHONE_MISMATCH");
    }
    if (transfer.expiresAt.getTime() < Date.now()) {
      await tx.voucherTransfer.update({
        where: { id: transfer.id },
        data: { status: "EXPIRED" },
      });
      throw new Error("TRANSFER_EXPIRED");
    }

    await tx.$executeRaw`
      SELECT id FROM "Voucher" WHERE id = ${transfer.voucherId} FOR UPDATE
    `;
    const voucher = await tx.voucher.findUniqueOrThrow({
      where: { id: transfer.voucherId },
    });
    if (voucher.status !== "TRANSFER_PENDING") {
      throw new Error("INVALID_STATE");
    }
    if (voucher.transferredOnce) {
      throw new Error("VOUCHER_ALREADY_TRANSFERRED");
    }

    const claimed = await tx.voucherTransfer.updateMany({
      where: { id: transfer.id, status: "PENDING" },
      data: {
        status: "ACCEPTED",
        acceptedById: input.acceptorCustomerId,
      },
    });
    if (claimed.count !== 1) {
      throw new Error("TRANSFER_RACE");
    }

    await tx.voucher.update({
      where: { id: voucher.id },
      data: {
        status: transitionVoucher("TRANSFER_PENDING", "ACCEPT_TRANSFER"),
        ownerCustomerId: input.acceptorCustomerId,
        transferredOnce: true,
      },
    });

    return { voucherId: voucher.id, publicToken: voucher.publicToken };
  });
}

export async function extendVoucher(
  db: PrismaClient,
  input: {
    voucherId: string;
    newExpiresAt: Date;
    reason: string;
    actorId: string;
  },
) {
  if (!input.reason.trim()) throw new Error("REASON_REQUIRED");
  const voucher = await db.voucher.findUnique({
    where: { id: input.voucherId },
  });
  if (!voucher) throw new Error("NOT_FOUND");
  if (voucher.status === "REDEEMED" || voucher.status === "CANCELLED") {
    throw new Error("INVALID_STATE");
  }
  await db.voucher.update({
    where: { id: voucher.id },
    data: {
      expiresAt: input.newExpiresAt,
      status: voucher.status === "EXPIRED" ? "ACTIVE" : voucher.status,
    },
  });
}

export async function listCustomerVouchers(
  db: PrismaClient,
  customerId: string,
) {
  const now = new Date();
  const vouchers = await db.voucher.findMany({
    where: {
      ownerCustomerId: customerId,
      status: {
        in: [
          "ACTIVE",
          "PENDING_PAYMENT",
          "TRANSFER_PENDING",
          "REDEEMED",
          "EXPIRED",
          "CANCELLED",
        ],
      },
    },
    include: { product: { select: { name: true } } },
    orderBy: [{ updatedAt: "desc" }],
    take: 80,
  });
  return vouchers.map((v) => {
    const effectiveStatus = voucherState(
      {
        status: v.status,
        expiresAt: v.expiresAt,
        transferredOnce: v.transferredOnce,
      },
      now,
    );
    return {
      id: v.id,
      kind: v.kind,
      status: v.status,
      effectiveStatus,
      publicToken: v.publicToken,
      productName: v.product.name,
      expiresAt: v.expiresAt,
      transferredOnce: v.transferredOnce,
      redeemedTicketId: v.redeemedTicketId,
    };
  });
}

export async function resolveVoucherPublic(
  db: PrismaClient,
  publicToken: string,
) {
  const voucher = await db.voucher.findUnique({
    where: { publicToken },
    include: { product: { select: { name: true, priceTtc: true } } },
  });
  if (!voucher) return null;
  const status = voucherState(
    {
      status: voucher.status,
      expiresAt: voucher.expiresAt,
      transferredOnce: voucher.transferredOnce,
    },
    new Date(),
  );
  return {
    id: voucher.id,
    status,
    productName: voucher.product.name,
    faceValue: voucher.priceTtcSnapshot || voucher.product.priceTtc,
    expiresAt: voucher.expiresAt,
  };
}
