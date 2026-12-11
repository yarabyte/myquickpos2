import type { PrismaClient } from "@prisma/client";
import QRCode from "qrcode";
import { audit } from "@/lib/audit";
import { getEnv } from "@/lib/env";
import { normalizePhone } from "@/lib/phone";
import { sealSecret } from "@/lib/secret-box";
import { WasenderClient } from "@/server/services/wasender-client";

export type WasenderSessionPublic = {
  configured: boolean;
  /** db = session créée depuis l’admin ; env = clé .env seule ; none = rien */
  credentialSource: "db" | "env" | "none";
  phone: string | null;
  status: string | null;
  providerSessionId: number | null;
  lastQrAt: string | null;
  qrDataUrl: string | null;
};

async function qrDataUrlFromString(
  qrCode: string | null | undefined,
): Promise<string | null> {
  if (!qrCode) return null;
  try {
    return await QRCode.toDataURL(qrCode, {
      errorCorrectionLevel: "M",
      margin: 1,
      width: 280,
    });
  } catch {
    return null;
  }
}

function normalizeStatus(status: string): string {
  const s = status.trim().toLowerCase();
  if (
    s.includes("need_scan") ||
    s.includes("need-scan") ||
    s.includes("qr") ||
    s === "need_scan"
  ) {
    return "NEED_SCAN";
  }
  if (
    s.includes("connect") ||
    s === "open" ||
    s === "ready" ||
    s === "connected"
  ) {
    return "connected";
  }
  if (s.includes("disconnect") || s.includes("logged")) {
    return "disconnected";
  }
  return status.slice(0, 40);
}

function envCredentialSource(): "env" | "none" {
  const env = getEnv();
  return env.WASENDER_API_KEY ? "env" : "none";
}

/**
 * PAT = Settings → Personal Access Token.
 * Session API keys look like "{id}|{secret}" and must not be used as PAT.
 */
export function validateWasenderPat(
  pat: string,
  apiKey: string,
): "ok" | "PAT_MISSING" | "PAT_IS_SESSION_KEY" {
  const trimmed = pat.trim();
  if (!trimmed) return "PAT_MISSING";
  const key = apiKey.trim();
  if ((key.length > 0 && trimmed === key) || /^\d+\|/.test(trimmed)) {
    return "PAT_IS_SESSION_KEY";
  }
  return "ok";
}

export async function getWasenderSessionPublic(
  db: PrismaClient,
  client: WasenderClient = new WasenderClient(),
): Promise<WasenderSessionPublic> {
  const row = await db.wasenderSession.findUnique({
    where: { id: "default" },
  });
  if (!row) {
    const source = envCredentialSource();
    return {
      configured: source === "env",
      credentialSource: source,
      phone: null,
      status: source === "env" ? "connected" : null,
      providerSessionId: null,
      lastQrAt: null,
      qrDataUrl: null,
    };
  }

  let status = row.status;
  let qrDataUrl: string | null = null;

  if (status === "NEED_SCAN") {
    const qr = await client.getQrCode(row.providerSessionId);
    if (qr.ok) {
      qrDataUrl = await qrDataUrlFromString(qr.qrCode);
      await db.wasenderSession.update({
        where: { id: "default" },
        data: { lastQrAt: new Date() },
      });
    }
  } else {
    const remote = await client.getSessionStatus(row.providerSessionId);
    if (remote.ok) {
      status = normalizeStatus(remote.status);
      if (status !== row.status) {
        await db.wasenderSession.update({
          where: { id: "default" },
          data: { status },
        });
        if (status === "connected") {
          await db.whatsAppQueueState.upsert({
            where: { id: "default" },
            create: { id: "default", sessionConnected: true },
            update: { sessionConnected: true },
          });
        }
      }
    }
  }

  return {
    configured: true,
    credentialSource: "db",
    phone: row.phone,
    status,
    providerSessionId: row.providerSessionId,
    lastQrAt: row.lastQrAt?.toISOString() ?? null,
    qrDataUrl,
  };
}

export async function createWasenderSession(
  db: PrismaClient,
  input: {
    phone: string;
    actorId: string;
    ip?: string | null;
    deviceId?: string | null;
  },
  client: WasenderClient = new WasenderClient(),
): Promise<
  { ok: true; session: WasenderSessionPublic } | { ok: false; reason: string }
> {
  const phone = normalizePhone(input.phone);
  if (!phone) {
    return { ok: false, reason: "INVALID_PHONE" };
  }

  const existing = await db.wasenderSession.findUnique({
    where: { id: "default" },
  });
  if (existing) {
    return { ok: false, reason: "SESSION_EXISTS" };
  }

  const env = getEnv();
  const patCheck = validateWasenderPat(
    env.WASENDER_PERSONAL_ACCESS_TOKEN,
    env.WASENDER_API_KEY,
  );
  if (patCheck !== "ok") {
    return { ok: false, reason: patCheck };
  }

  const settings = await db.settings.findUnique({
    where: { id: "default" },
    select: { name: true },
  });
  const name = (settings?.name?.trim() || "MyQuickPOS").slice(0, 80);
  const webhookUrl = `${env.APP_URL.replace(/\/$/, "")}/api/webhooks/wasender`;

  const created = await client.createSession({
    name,
    phoneNumber: phone,
    webhookUrl,
  });
  if (!created.ok) {
    if (created.status === 401 || created.status === 403) {
      return { ok: false, reason: "PAT_UNAUTHORIZED" };
    }
    if (/limit/i.test(created.message) || created.status === 402) {
      return { ok: false, reason: "SESSION_LIMIT" };
    }
    return { ok: false, reason: created.message || "CREATE_FAILED" };
  }

  const apiKeyEnc = sealSecret(created.apiKey, env.AUTH_SECRET);
  const webhookSecretEnc = sealSecret(created.webhookSecret, env.AUTH_SECRET);
  const status = normalizeStatus(created.status);

  await db.wasenderSession.create({
    data: {
      id: "default",
      providerSessionId: created.id,
      name: created.name,
      phone,
      apiKeyEnc,
      webhookSecretEnc,
      status,
    },
  });

  await audit(
    {
      actorId: input.actorId,
      deviceId: input.deviceId ?? null,
      ip: input.ip ?? null,
      action: "whatsapp.session_created",
      entityType: "WasenderSession",
      entityId: "default",
      after: { phone, providerSessionId: created.id, status },
    },
    db,
  );

  // Immediately start QR linking.
  const connected = await connectWasenderSession(
    db,
    {
      actorId: input.actorId,
      ip: input.ip ?? null,
      deviceId: input.deviceId ?? null,
    },
    client,
  );
  if (connected.ok) {
    return connected;
  }

  const session = await getWasenderSessionPublic(db, client);
  return { ok: true, session };
}

export async function connectWasenderSession(
  db: PrismaClient,
  input: {
    actorId: string;
    ip?: string | null;
    deviceId?: string | null;
  },
  client: WasenderClient = new WasenderClient(),
): Promise<
  { ok: true; session: WasenderSessionPublic } | { ok: false; reason: string }
> {
  const row = await db.wasenderSession.findUnique({
    where: { id: "default" },
  });
  if (!row) {
    return { ok: false, reason: "NOT_FOUND" };
  }

  const connected = await client.connectSession(row.providerSessionId);
  if (!connected.ok) {
    return { ok: false, reason: connected.message || "CONNECT_FAILED" };
  }

  const status = normalizeStatus(connected.status);
  let qrDataUrl = await qrDataUrlFromString(connected.qrCode);

  if (!qrDataUrl && status === "NEED_SCAN") {
    const qr = await client.getQrCode(row.providerSessionId);
    if (qr.ok) {
      qrDataUrl = await qrDataUrlFromString(qr.qrCode);
    }
  }

  const lastQrAt = qrDataUrl ? new Date() : row.lastQrAt;
  await db.wasenderSession.update({
    where: { id: "default" },
    data: {
      status,
      ...(lastQrAt ? { lastQrAt } : {}),
    },
  });

  if (status === "connected") {
    await db.whatsAppQueueState.upsert({
      where: { id: "default" },
      create: { id: "default", sessionConnected: true },
      update: { sessionConnected: true, paused: false, pausedReason: null },
    });
    await audit(
      {
        actorId: input.actorId,
        deviceId: input.deviceId ?? null,
        ip: input.ip ?? null,
        action: "whatsapp.session_connected",
        entityType: "WasenderSession",
        entityId: "default",
        after: { status },
      },
      db,
    );
  }

  return {
    ok: true,
    session: {
      configured: true,
      credentialSource: "db",
      phone: row.phone,
      status,
      providerSessionId: row.providerSessionId,
      lastQrAt: lastQrAt?.toISOString() ?? null,
      qrDataUrl,
    },
  };
}

export async function refreshWasenderQr(
  db: PrismaClient,
  client: WasenderClient = new WasenderClient(),
): Promise<
  { ok: true; session: WasenderSessionPublic } | { ok: false; reason: string }
> {
  const row = await db.wasenderSession.findUnique({
    where: { id: "default" },
  });
  if (!row) {
    return { ok: false, reason: "NOT_FOUND" };
  }

  // Re-trigger connect then fetch QR (Wasender requires connect first).
  const connected = await client.connectSession(row.providerSessionId);
  let qrCode: string | null = connected.ok ? connected.qrCode : null;
  if (!qrCode) {
    const qr = await client.getQrCode(row.providerSessionId);
    if (qr.ok) qrCode = qr.qrCode;
  }
  if (!qrCode) {
    return { ok: false, reason: "QR_UNAVAILABLE" };
  }

  const qrDataUrl = await qrDataUrlFromString(qrCode);
  const lastQrAt = new Date();
  await db.wasenderSession.update({
    where: { id: "default" },
    data: { status: "NEED_SCAN", lastQrAt },
  });

  return {
    ok: true,
    session: {
      configured: true,
      credentialSource: "db",
      phone: row.phone,
      status: "NEED_SCAN",
      providerSessionId: row.providerSessionId,
      lastQrAt: lastQrAt.toISOString(),
      qrDataUrl,
    },
  };
}

export async function refreshWasenderStatus(
  db: PrismaClient,
  client: WasenderClient = new WasenderClient(),
): Promise<WasenderSessionPublic> {
  return getWasenderSessionPublic(db, client);
}

export async function disconnectWasenderSession(
  db: PrismaClient,
  input: {
    actorId: string;
    ip?: string | null;
    deviceId?: string | null;
  },
  client: WasenderClient = new WasenderClient(),
): Promise<{ ok: true } | { ok: false; reason: string }> {
  const row = await db.wasenderSession.findUnique({
    where: { id: "default" },
  });
  if (!row) {
    return { ok: false, reason: "NOT_FOUND" };
  }
  const result = await client.disconnectSession(row.providerSessionId);
  if (!result.ok) {
    return { ok: false, reason: result.message || "DISCONNECT_FAILED" };
  }
  await db.wasenderSession.update({
    where: { id: "default" },
    data: { status: "disconnected" },
  });
  await db.whatsAppQueueState.updateMany({
    where: { id: "default" },
    data: { sessionConnected: false },
  });
  await audit(
    {
      actorId: input.actorId,
      deviceId: input.deviceId ?? null,
      ip: input.ip ?? null,
      action: "whatsapp.session_disconnected",
      entityType: "WasenderSession",
      entityId: "default",
    },
    db,
  );
  return { ok: true };
}

export async function deleteWasenderSession(
  db: PrismaClient,
  input: {
    actorId: string;
    ip?: string | null;
    deviceId?: string | null;
  },
  client: WasenderClient = new WasenderClient(),
): Promise<{ ok: true } | { ok: false; reason: string }> {
  const row = await db.wasenderSession.findUnique({
    where: { id: "default" },
  });
  if (!row) {
    return { ok: false, reason: "NOT_FOUND" };
  }
  const result = await client.deleteSession(row.providerSessionId);
  // Delete local row even if remote already gone.
  if (!result.ok && result.status !== 404) {
    return { ok: false, reason: result.message || "DELETE_FAILED" };
  }
  await db.wasenderSession.delete({ where: { id: "default" } });
  await db.whatsAppQueueState.upsert({
    where: { id: "default" },
    create: {
      id: "default",
      sessionConnected: false,
      paused: true,
      pausedReason: "SESSION_DELETED",
      pausedAt: new Date(),
    },
    update: {
      sessionConnected: false,
      paused: true,
      pausedReason: "SESSION_DELETED",
      pausedAt: new Date(),
    },
  });
  await audit(
    {
      actorId: input.actorId,
      deviceId: input.deviceId ?? null,
      ip: input.ip ?? null,
      action: "whatsapp.session_deleted",
      entityType: "WasenderSession",
      entityId: "default",
      before: { phone: row.phone, providerSessionId: row.providerSessionId },
    },
    db,
  );
  return { ok: true };
}
