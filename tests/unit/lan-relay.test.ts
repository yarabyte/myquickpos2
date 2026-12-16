import { describe, expect, it, vi } from "vitest";
import {
  decodePair,
  isLocalHubUrl,
  isNetworkFailure,
  performSalleSend,
  replayPending,
} from "@/lib/lan-relay-logic";

describe("bascule salle vers le relais", () => {
  it("envoie au serveur quand il répond", async () => {
    const sendToHub = vi.fn();
    const result = await performSalleSend({
      forceHub: false,
      hubReady: true,
      sendToServer: async () => undefined,
      sendToHub,
    });
    expect(result).toEqual({ ok: true, via: "server" });
    expect(sendToHub).not.toHaveBeenCalled();
  });

  it("bascule l’envoi vers le relais quand le serveur est injoignable", async () => {
    const sendToHub = vi.fn();
    const result = await performSalleSend({
      forceHub: false,
      hubReady: true,
      sendToServer: async () => {
        throw new TypeError("Failed to fetch");
      },
      sendToHub,
    });
    expect(result).toEqual({ ok: true, via: "hub" });
    expect(sendToHub).toHaveBeenCalledOnce();
  });

  it("n’envoie pas au relais une erreur métier", async () => {
    const sendToHub = vi.fn();
    const result = await performSalleSend({
      forceHub: false,
      hubReady: true,
      sendToServer: async () => {
        throw new Error("VERSION_CONFLICT");
      },
      sendToHub,
    });
    expect(result).toEqual({ ok: false, reason: "GENERIC" });
    expect(sendToHub).not.toHaveBeenCalled();
  });

  it("demande de configurer le relais si le réseau tombe", async () => {
    const result = await performSalleSend({
      forceHub: false,
      hubReady: false,
      sendToServer: async () => {
        throw new TypeError("Failed to fetch");
      },
      sendToHub: async () => undefined,
    });
    expect(result).toEqual({ ok: false, reason: "NOT_CONFIGURED" });
  });

  it("reconnaît une coupure réseau", () => {
    expect(isNetworkFailure(new TypeError("Failed to fetch"))).toBe(true);
    expect(isNetworkFailure(new Error("VERSION_CONFLICT"))).toBe(false);
  });
});

describe("reprise idempotente", () => {
  it("n’acquitte pas si la synchro échoue", async () => {
    const ack = vi.fn();
    const result = await replayPending({
      operations: [{ id: "op-00000001" }],
      postSync: async () => {
        throw new Error("offline");
      },
      ack,
    });
    expect(result.acked).toEqual([]);
    expect(ack).not.toHaveBeenCalled();
  });

  it("acquitte seulement les opérations appliquées ou déjà connues", async () => {
    const ack = vi.fn();
    const result = await replayPending({
      operations: [{ id: "op-applied1" }, { id: "op-rejected" }],
      postSync: async () => [
        { id: "op-applied1", status: "applied" },
        { id: "op-rejected", status: "rejected" },
      ],
      ack,
    });
    expect(result.acked).toEqual(["op-applied1"]);
    expect(ack).toHaveBeenCalledWith(["op-applied1"]);
  });
});

describe("adresse du relais", () => {
  it("n’accepte qu’une adresse locale", () => {
    expect(isLocalHubUrl("http://192.168.1.20:9130")).toBe(true);
    expect(isLocalHubUrl("http://10.0.0.4:9130")).toBe(true);
    expect(isLocalHubUrl("http://127.0.0.1:9130")).toBe(true);
    expect(isLocalHubUrl("https://example.com")).toBe(false);
    expect(isLocalHubUrl("http://8.8.8.8:9130")).toBe(false);
    expect(isLocalHubUrl("javascript:alert(1)")).toBe(false);
    expect(
      decodePair(
        JSON.stringify({ url: "https://example.com", token: "a".repeat(20) }),
      ),
    ).toBeNull();
    expect(
      decodePair(
        JSON.stringify({
          url: "http://192.168.0.12:9130",
          token: "tablet-token-0123456789",
        }),
      )?.url,
    ).toBe("http://192.168.0.12:9130");
  });
});
