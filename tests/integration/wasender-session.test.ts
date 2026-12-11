import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { http, HttpResponse } from "msw";
import { setupServer } from "msw/node";
import { resetEnvCache } from "@/lib/env";
import { openSecret } from "@/lib/secret-box";
import { getWasenderCredentials } from "@/server/services/wasender-credentials";
import { WasenderClient } from "@/server/services/wasender-client";
import {
  createWasenderSession,
  deleteWasenderSession,
} from "@/server/services/wasender-session";
import { handleWasenderWebhook } from "@/server/services/wasender-webhook";
import { hashPin } from "@/server/services/pin";
import {
  getTestDatabase,
  resetPosTables,
  type TestDatabase,
} from "../helpers/db";
import { validEnvFixture } from "../helpers/env";

const API_KEY = "session-api-key-from-create";
const WEBHOOK_SECRET = "session-webhook-secret-from-create";

const server = setupServer(
  http.post("https://www.wasenderapi.com/api/whatsapp-sessions", () =>
    HttpResponse.json({
      success: true,
      data: {
        id: 42,
        name: "MyQuickPOS",
        phone_number: "+237690000099",
        status: "NEED_SCAN",
        api_key: API_KEY,
        webhook_secret: WEBHOOK_SECRET,
      },
    }),
  ),
  http.post(
    "https://www.wasenderapi.com/api/whatsapp-sessions/42/connect",
    () =>
      HttpResponse.json({
        success: true,
        data: {
          status: "NEED_SCAN",
          qrCode: "2@fake-qr-payload-for-tests",
        },
      }),
  ),
  http.get("https://www.wasenderapi.com/api/whatsapp-sessions/42/qrcode", () =>
    HttpResponse.json({
      success: true,
      data: { qrCode: "2@fake-qr-payload-for-tests" },
    }),
  ),
  http.get("https://www.wasenderapi.com/api/whatsapp-sessions/42/status", () =>
    HttpResponse.json({
      success: true,
      data: { status: "connected" },
    }),
  ),
  http.get("https://www.wasenderapi.com/api/whatsapp-sessions/42", () =>
    HttpResponse.json({
      success: true,
      data: { status: "connected" },
    }),
  ),
  http.delete("https://www.wasenderapi.com/api/whatsapp-sessions/42", () =>
    HttpResponse.json({ success: true }),
  ),
);

describe("session Wasender admin", () => {
  let db: TestDatabase;
  let adminId: string;

  beforeAll(async () => {
    for (const [k, v] of Object.entries(validEnvFixture())) {
      process.env[k] = v;
    }
    resetEnvCache();
    server.listen();
    db = await getTestDatabase();
  }, 180_000);

  afterAll(async () => {
    server.close();
    if (db) await db.stop();
  });

  beforeEach(async () => {
    server.resetHandlers();
    const p = db.prisma;
    await resetPosTables(p);
    await p.wasenderSession.deleteMany();
    await p.inboundEvent.deleteMany();
    await p.outboundMessage.deleteMany();
    await p.whatsAppQueueState.deleteMany();
    await p.user.deleteMany();
    await p.settings.upsert({
      where: { id: "default" },
      create: { id: "default", name: "Buffet Test" },
      update: { name: "Buffet Test" },
    });

    const pinHash = await hashPin("1111");
    const admin = await p.user.create({
      data: {
        phone: `+2376900${String(Date.now()).slice(-6)}`,
        firstName: "Ada",
        lastName: "Admin",
        role: "ADMIN",
        pinHash,
      },
    });
    adminId = admin.id;
  });

  it("crée une session, chiffre les secrets et accepte le webhook", async () => {
    const client = new WasenderClient("", fetch, 15_000, "wasender-pat-test");
    const created = await createWasenderSession(
      db.prisma,
      { phone: "+237690000099", actorId: adminId },
      client,
    );
    expect(created.ok).toBe(true);
    if (!created.ok) return;

    expect(created.session.configured).toBe(true);
    expect(created.session.status).toBe("NEED_SCAN");
    expect(created.session.qrDataUrl).toMatch(/^data:image\/png/);

    const row = await db.prisma.wasenderSession.findUniqueOrThrow({
      where: { id: "default" },
    });
    expect(row.apiKeyEnc).not.toContain(API_KEY);
    expect(openSecret(row.apiKeyEnc, "a".repeat(32))).toBe(API_KEY);

    const creds = await getWasenderCredentials(db.prisma);
    expect(creds?.source).toBe("db");
    expect(creds?.apiKey).toBe(API_KEY);
    expect(creds?.webhookSecret).toBe(WEBHOOK_SECRET);

    const webhook = await handleWasenderWebhook(db.prisma, {
      signature: WEBHOOK_SECRET,
      body: {
        event: "session.status",
        id: "evt-1",
        data: { status: "connected" },
      },
    });
    expect(webhook).toEqual({ ok: true });

    const after = await db.prisma.wasenderSession.findUniqueOrThrow({
      where: { id: "default" },
    });
    expect(after.status).toBe("connected");
  });

  it("refuse un second create si session déjà présente", async () => {
    const client = new WasenderClient("", fetch, 15_000, "wasender-pat-test");
    await createWasenderSession(
      db.prisma,
      { phone: "+237690000099", actorId: adminId },
      client,
    );
    const second = await createWasenderSession(
      db.prisma,
      { phone: "+237690000098", actorId: adminId },
      client,
    );
    expect(second).toEqual({ ok: false, reason: "SESSION_EXISTS" });
  });

  it("utilise WASENDER_API_KEY sans session DB", async () => {
    const creds = await getWasenderCredentials(db.prisma);
    expect(creds?.source).toBe("env");
    expect(creds?.apiKey).toBe("wasender-test-key");
  });

  it("refuse create sans PAT", async () => {
    const prev = process.env.WASENDER_PERSONAL_ACCESS_TOKEN;
    process.env.WASENDER_PERSONAL_ACCESS_TOKEN = "";
    resetEnvCache();
    try {
      const result = await createWasenderSession(db.prisma, {
        phone: "+237690000099",
        actorId: adminId,
      });
      expect(result).toEqual({ ok: false, reason: "PAT_MISSING" });
    } finally {
      process.env.WASENDER_PERSONAL_ACCESS_TOKEN = prev;
      resetEnvCache();
    }
  });

  it("refuse create si le PAT est une clé de session", async () => {
    const prevPat = process.env.WASENDER_PERSONAL_ACCESS_TOKEN;
    const prevKey = process.env.WASENDER_API_KEY;
    process.env.WASENDER_API_KEY = "42|session-secret-abc";
    process.env.WASENDER_PERSONAL_ACCESS_TOKEN = "42|session-secret-abc";
    resetEnvCache();
    try {
      const sameAsApiKey = await createWasenderSession(db.prisma, {
        phone: "+237690000099",
        actorId: adminId,
      });
      expect(sameAsApiKey).toEqual({
        ok: false,
        reason: "PAT_IS_SESSION_KEY",
      });

      process.env.WASENDER_PERSONAL_ACCESS_TOKEN = "99|other-session-key";
      resetEnvCache();
      const looksLikeSessionKey = await createWasenderSession(db.prisma, {
        phone: "+237690000099",
        actorId: adminId,
      });
      expect(looksLikeSessionKey).toEqual({
        ok: false,
        reason: "PAT_IS_SESSION_KEY",
      });
    } finally {
      process.env.WASENDER_PERSONAL_ACCESS_TOKEN = prevPat;
      process.env.WASENDER_API_KEY = prevKey;
      resetEnvCache();
    }
  });

  it("supprime la session et met la file en pause", async () => {
    const client = new WasenderClient("", fetch, 15_000, "wasender-pat-test");
    await createWasenderSession(
      db.prisma,
      { phone: "+237690000099", actorId: adminId },
      client,
    );
    const deleted = await deleteWasenderSession(
      db.prisma,
      { actorId: adminId },
      client,
    );
    expect(deleted).toEqual({ ok: true });
    expect(
      await db.prisma.wasenderSession.findUnique({ where: { id: "default" } }),
    ).toBeNull();

    const queue = await db.prisma.whatsAppQueueState.findUnique({
      where: { id: "default" },
    });
    expect(queue?.paused).toBe(true);
    expect(queue?.pausedReason).toBe("SESSION_DELETED");
  });
});
