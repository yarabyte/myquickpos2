#!/usr/bin/env tsx
import { parseArgs } from "node:util";
import { prisma } from "../src/lib/db";
import { audit } from "../src/lib/audit";
import { normalizePhone } from "../src/lib/phone";
import {
  generateRecoveryCodes,
  storeRecoveryCodes,
} from "../src/server/services/recovery";

async function main(): Promise<void> {
  const { values } = parseArgs({
    options: {
      phone: { type: "string" },
    },
  });

  if (!values.phone) {
    // eslint-disable-next-line no-console
    console.error("Usage: pnpm admin:reset --phone +2376…");
    process.exit(1);
  }

  const phone = normalizePhone(values.phone);
  if (!phone) {
    // eslint-disable-next-line no-console
    console.error("Téléphone invalide");
    process.exit(1);
  }

  const admin = await prisma.user.findFirst({
    where: { phone, role: "ADMIN" },
  });
  if (!admin) {
    // eslint-disable-next-line no-console
    console.error("Admin introuvable");
    process.exit(1);
  }

  await prisma.user.update({
    where: { id: admin.id },
    data: {
      isActive: true,
      deletedAt: null,
      failedPinCount: 0,
      lockedUntil: null,
    },
  });

  await prisma.recoveryCode.deleteMany({ where: { userId: admin.id } });
  const codes = generateRecoveryCodes(10);
  await storeRecoveryCodes(prisma, admin.id, codes);

  await audit({
    actorId: admin.id,
    action: "admin.reset",
    entityType: "User",
    entityId: admin.id,
    reason: "cli_admin_reset",
  });

  // eslint-disable-next-line no-console
  console.log("Admin réactivé. Nouveaux codes de secours (une seule fois) :");
  for (const code of codes) {
    // eslint-disable-next-line no-console
    console.log(code);
  }
}

main()
  .catch((error: unknown) => {
    // eslint-disable-next-line no-console
    console.error(error);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
