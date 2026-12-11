/**
 * Régénère les jetons tablette/caisse et affiche les URLs d’appairage LAN.
 * Usage: pnpm exec tsx scripts/print-lan-device-links.ts
 */
import { PrismaClient } from "@prisma/client";
import { generateOpaqueToken, hashToken } from "../src/lib/crypto-token";

const prisma = new PrismaClient();

async function main(): Promise<void> {
  const lanHost =
    process.env.DEV_LAN_HOST?.trim() ||
    new URL(process.env.APP_URL ?? "http://localhost:3000").hostname;
  const base = `http://${lanHost}:3000`;

  const devices = await prisma.device.findMany({
    where: { isActive: true, kind: { in: ["TABLET", "POS"] } },
    orderBy: { kind: "asc" },
  });

  if (devices.length === 0) {
    throw new Error("Aucun appareil TABLET/POS — lance pnpm db:seed d’abord.");
  }

  process.stdout.write(`
═══════════════════════════════════════════════════════════
  Liens téléphone (même Wi‑Fi que le Mac)
  Base : ${base}
═══════════════════════════════════════════════════════════

`);

  for (const device of devices) {
    const token = generateOpaqueToken(32);
    await prisma.device.update({
      where: { id: device.id },
      data: { tokenHash: hashToken(token), lastSeenAt: new Date() },
    });

    const next = device.kind === "TABLET" ? "/salle" : "/caisse";
    const pin = device.kind === "TABLET" ? "4444 (serveur)" : "3333 (caisse)";
    const pairUrl = `${base}/api/dev/device?token=${encodeURIComponent(token)}&next=${encodeURIComponent(next)}`;

    process.stdout.write(`${device.kind} — ${device.name}
  1. Ouvre (appairage cookie) :
     ${pairUrl}
  2. Puis PIN ${pin}
  3. Ou après appairage : ${base}${next}

`);
  }

  process.stdout.write(`Login direct : ${base}/login
PIN démo : admin 1111 · manager 2222 · caisse 3333 · serveur 4444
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
