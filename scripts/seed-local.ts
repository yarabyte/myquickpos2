/**
 * Seed local de démo — NE PAS utiliser en production.
 *
 * Usage: pnpm db:seed
 */
import { PrismaClient } from "@prisma/client";
import { generateOpaqueToken, hashToken } from "../src/lib/crypto-token";
import { phoneFieldsForUser } from "../src/lib/user-phone";
import { hashPin } from "../src/server/services/pin";
import {
  generateRecoveryCodes,
  storeRecoveryCodes,
} from "../src/server/services/recovery";

const prisma = new PrismaClient();

const PIN = {
  admin: "1111",
  manager: "2222",
  cashier: "3333",
  waiter: "4444",
} as const;

const PHONE = {
  admin: "+237690000001",
  manager: "+237690000002",
  cashier: "+237690000003",
  waiter: "+237690000004",
  customer: "+237690000010",
} as const;

function assertLocal(): void {
  const url = process.env.APP_URL ?? "";
  const nodeEnv = process.env.NODE_ENV ?? "development";
  if (nodeEnv === "production") {
    throw new Error("seed-local interdit en production");
  }
  if (
    url &&
    !url.includes("localhost") &&
    !url.includes("127.0.0.1") &&
    !/^https?:\/\/(192\.168\.|10\.|172\.(1[6-9]|2\d|3[0-1])\.)/.test(url)
  ) {
    throw new Error(`APP_URL non local (${url}) — abort seed`);
  }
}

async function wipeDemoData(): Promise<void> {
  await prisma.$executeRawUnsafe(
    `ALTER TABLE "Ticket" DISABLE TRIGGER ticket_no_delete`,
  );
  await prisma.$executeRawUnsafe(
    `ALTER TABLE "Ticket" DISABLE TRIGGER ticket_no_update`,
  );
  try {
    // TRUNCATE bypasses row DELETE triggers (audit / ticket immutability).
    const tables = [
      "InvoicePayment",
      "InvoiceLine",
      "Reminder",
      "Invoice",
      "QuoteLine",
      "Quote",
      "Reservation",
      "CompanyContact",
      "Company",
      "Campaign",
      "VoucherTransfer",
      "Voucher",
      "LoyaltyLedger",
      "LoyaltyRule",
      "Consent",
      "BirthdaySend",
      "Customer",
      "Payment",
      "PrintJob",
      "Ticket",
      "Discount",
      "OrderLine",
      "Order",
      "CashSession",
      "SyncOperation",
      "OutboundMessage",
      "InboundEvent",
      "ElevationToken",
      "RecoveryCode",
      "OtpChallenge",
      "Verification",
      "Session",
      "Account",
      "DeviceUser",
      "DevicePairing",
      "Device",
      "ProductOption",
      "Product",
      "Category",
      "Table",
      "Zone",
      "AuditLog",
      "RateLimiterFlexible",
      "User",
    ];
    for (const table of tables) {
      await prisma.$executeRawUnsafe(
        `TRUNCATE TABLE "${table}" RESTART IDENTITY CASCADE`,
      );
    }
  } finally {
    await prisma.$executeRawUnsafe(
      `ALTER TABLE "Ticket" ENABLE TRIGGER ticket_no_delete`,
    );
    await prisma.$executeRawUnsafe(
      `ALTER TABLE "Ticket" ENABLE TRIGGER ticket_no_update`,
    );
  }
}

async function main(): Promise<void> {
  assertLocal();
  await wipeDemoData();

  const [adminPin, managerPin, cashierPin, waiterPin] = await Promise.all([
    hashPin(PIN.admin),
    hashPin(PIN.manager),
    hashPin(PIN.cashier),
    hashPin(PIN.waiter),
  ]);

  const admin = await prisma.user.create({
    data: {
      ...phoneFieldsForUser(PHONE.admin),
      firstName: "Ada",
      lastName: "Admin",
      name: "Ada Admin",
      role: "ADMIN",
      pinHash: adminPin,
      isActive: true,
    },
  });
  const manager = await prisma.user.create({
    data: {
      ...phoneFieldsForUser(PHONE.manager),
      firstName: "Marc",
      lastName: "Manager",
      name: "Marc Manager",
      role: "MANAGER",
      pinHash: managerPin,
      isActive: true,
    },
  });
  const cashier = await prisma.user.create({
    data: {
      ...phoneFieldsForUser(PHONE.cashier),
      firstName: "Cathy",
      lastName: "Caisse",
      name: "Cathy Caisse",
      role: "CASHIER",
      pinHash: cashierPin,
      isActive: true,
    },
  });
  const waiter = await prisma.user.create({
    data: {
      ...phoneFieldsForUser(PHONE.waiter),
      firstName: "Sam",
      lastName: "Serveur",
      name: "Sam Serveur",
      role: "WAITER",
      pinHash: waiterPin,
      isActive: true,
    },
  });

  const recoveryCodes = generateRecoveryCodes(10);
  await storeRecoveryCodes(prisma, admin.id, recoveryCodes);

  await prisma.settings.upsert({
    where: { id: "default" },
    create: {
      id: "default",
      name: "Buffet Douala Demo",
      primary: "#18181b",
      secondary: "#f4f4f5",
      accent: "#2563eb",
      legalName: "Buffet Douala SARL",
      phone: "+237690000000",
      address: "Akwa, Douala",
      vatRateBps: 1925,
      installCompletedAt: new Date(),
    },
    update: {
      name: "Buffet Douala Demo",
      primary: "#18181b",
      secondary: "#f4f4f5",
      accent: "#2563eb",
      legalName: "Buffet Douala SARL",
      phone: "+237690000000",
      address: "Akwa, Douala",
      vatRateBps: 1925,
      installCompletedAt: new Date(),
    },
  });

  const tabletToken = generateOpaqueToken(32);
  const posToken = generateOpaqueToken(32);

  const tablet = await prisma.device.create({
    data: {
      name: "Tablette Salle 1",
      kind: "TABLET",
      tokenHash: hashToken(tabletToken),
      stationCode: "T1",
      isActive: true,
      lastSeenAt: new Date(),
    },
  });
  const pos = await prisma.device.create({
    data: {
      name: "Caisse Principale",
      kind: "POS",
      tokenHash: hashToken(posToken),
      stationCode: "C1",
      isActive: true,
      lastSeenAt: new Date(),
    },
  });

  await prisma.deviceUser.createMany({
    data: [
      { deviceId: tablet.id, userId: waiter.id },
      { deviceId: tablet.id, userId: manager.id },
      { deviceId: tablet.id, userId: admin.id },
      { deviceId: pos.id, userId: cashier.id },
      { deviceId: pos.id, userId: manager.id },
      { deviceId: pos.id, userId: admin.id },
    ],
  });

  const zone = await prisma.zone.create({
    data: { name: "Terrasse", sortOrder: 0 },
  });
  await prisma.table.createMany({
    data: [
      { zoneId: zone.id, number: 1, seats: 4, status: "FREE" },
      { zoneId: zone.id, number: 2, seats: 4, status: "FREE" },
      { zoneId: zone.id, number: 3, seats: 6, status: "FREE" },
      { zoneId: zone.id, number: 4, seats: 2, status: "FREE" },
    ],
  });
  const zoneSalon = await prisma.zone.create({
    data: { name: "Salon", sortOrder: 1 },
  });
  await prisma.table.createMany({
    data: [
      { zoneId: zoneSalon.id, number: 10, seats: 8, status: "FREE" },
      { zoneId: zoneSalon.id, number: 11, seats: 4, status: "FREE" },
    ],
  });

  const buffets = await prisma.category.create({
    data: { name: "Buffets", sortOrder: 0 },
  });
  const boissons = await prisma.category.create({
    data: { name: "Boissons", sortOrder: 1 },
  });
  const bar = await prisma.category.create({
    data: { name: "Bar", sortOrder: 2 },
  });

  const buffetMidi = await prisma.product.create({
    data: {
      categoryId: buffets.id,
      name: "Buffet midi",
      priceTtc: 5000,
      vatRateBp: 1925,
      kind: "BUFFET",
      outlet: "SALLE",
      isAvailable: true,
      sortOrder: 0,
    },
  });
  await prisma.product.createMany({
    data: [
      {
        categoryId: buffets.id,
        name: "Buffet soir",
        priceTtc: 6500,
        vatRateBp: 1925,
        kind: "BUFFET",
        outlet: "SALLE",
        isAvailable: true,
        sortOrder: 1,
      },
      {
        categoryId: buffets.id,
        name: "Enfant",
        priceTtc: 2500,
        vatRateBp: 1925,
        kind: "BUFFET",
        outlet: "SALLE",
        isAvailable: true,
        sortOrder: 2,
      },
      {
        categoryId: boissons.id,
        name: "Eau 1,5L",
        priceTtc: 1000,
        vatRateBp: 1925,
        kind: "STANDARD",
        outlet: "BOTH",
        isAvailable: true,
        sortOrder: 0,
      },
      {
        categoryId: boissons.id,
        name: "Jus ananas",
        priceTtc: 1500,
        vatRateBp: 1925,
        kind: "STANDARD",
        outlet: "BOTH",
        isAvailable: true,
        sortOrder: 1,
      },
      {
        categoryId: bar.id,
        name: "Castel 65cl",
        priceTtc: 1500,
        vatRateBp: 1925,
        kind: "STANDARD",
        outlet: "BAR",
        isAvailable: true,
        sortOrder: 0,
      },
      {
        categoryId: bar.id,
        name: "Whisky shot",
        priceTtc: 2000,
        vatRateBp: 1925,
        kind: "STANDARD",
        outlet: "BAR",
        isAvailable: true,
        sortOrder: 1,
      },
    ],
  });

  await prisma.loyaltyRule.create({
    data: {
      version: 1,
      x: 10,
      y: 1,
      eligibleProductIds: [buffetMidi.id],
      rewardValidityDays: 90,
      countMode: "PER_COVER",
      countVouchers: false,
      activeFrom: new Date(),
    },
  });

  await prisma.customer.create({
    data: {
      phone: PHONE.customer,
      firstName: "Client",
      lastName: "Demo",
      customerNumber: "MQ-00001",
      loyaltyConsentAt: new Date(),
      marketingConsentAt: new Date(),
    },
  });

  const company = await prisma.company.create({
    data: {
      legalName: "Entreprise Demo SA",
      niu: "M012345678901A",
      address: "Bonanjo, Douala",
      creditLimit: 500_000,
      paymentTermsDays: 30,
    },
  });
  await prisma.companyContact.create({
    data: {
      companyId: company.id,
      name: "Jean Contact",
      phone: "+237690000021",
      email: "jean@entreprise.cm",
      isPrimary: true,
    },
  });

  await prisma.whatsAppQueueState.upsert({
    where: { id: "default" },
    create: {
      id: "default",
      paused: false,
      ratePerMinute: 20,
      sessionConnected: true,
    },
    update: {
      paused: false,
      ratePerMinute: 20,
      sessionConnected: true,
    },
  });

  // Prefer localhost — matches `next dev` default and avoids HMR cross-origin freezes.
  const rawAppUrl = process.env.APP_URL ?? "http://localhost:3000";
  const base = rawAppUrl
    .replace(/127\.0\.0\.1/g, "localhost")
    .replace(/\/$/, "");

  process.stdout.write(`
═══════════════════════════════════════════════════════════
  MyQuickPOS — seed local OK
═══════════════════════════════════════════════════════════

Restaurant : Buffet Douala Demo

Comptes (PIN appareil) :
  Admin    ${PHONE.admin}   PIN ${PIN.admin}
  Manager  ${PHONE.manager}   PIN ${PIN.manager}
  Caisse   ${PHONE.cashier}   PIN ${PIN.cashier}
  Serveur  ${PHONE.waiter}   PIN ${PIN.waiter}

Admin sans OTP (onglet code de secours) :
  Téléphone : ${PHONE.admin}
  Codes     : ${recoveryCodes.join(", ")}

Appareils — ouvrir UNE URL pour poser le cookie mq_device :

  Tablette salle :
  ${base}/api/dev/device?token=${encodeURIComponent(tabletToken)}&next=/login

  Caisse :
  ${base}/api/dev/device?token=${encodeURIComponent(posToken)}&next=/login

Ensuite :
  1. Onglet « PIN » → saisir le PIN du rôle voulu
  2. Serveur → /salle   |  Caisse → /caisse   |  Admin → /admin

Client démo : ${PHONE.customer}
Entreprise  : Entreprise Demo SA

Catalogue : buffets, boissons, bar · 2 zones · 6 tables
Fidélité  : 10 buffets → 1 offert

═══════════════════════════════════════════════════════════
`);
}

main()
  .catch((error: unknown) => {
    process.stderr.write(`${error instanceof Error ? error.message : error}\n`);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
