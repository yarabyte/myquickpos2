import { isRedirectError } from "next/dist/client/components/redirect-error";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/rate-limit", () => ({
  rateLimit: vi.fn(),
}));
vi.mock("@/lib/session", () => ({
  createSessionForUser: vi.fn(),
  getRequestIp: vi.fn(async () => "1.2.3.4"),
}));
vi.mock("@/lib/audit", () => ({
  audit: vi.fn(),
}));
vi.mock("@/server/services/customer-activation-token", () => ({
  consumeCustomerActivationToken: vi.fn(),
}));
vi.mock("@/lib/db", () => ({
  prisma: {},
}));

import { activateCustomerByLinkAction } from "@/app/actions/customer-auth";
import { audit } from "@/lib/audit";
import { rateLimit } from "@/lib/rate-limit";
import { createSessionForUser } from "@/lib/session";
import { consumeCustomerActivationToken } from "@/server/services/customer-activation-token";

const TOKEN = "e".repeat(43);

describe("activateCustomerByLinkAction", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(rateLimit).mockResolvedValue(undefined);
  });

  it("ouvre une session client et envoie vers l’espace", async () => {
    vi.mocked(consumeCustomerActivationToken).mockResolvedValue({
      customerId: "cust-1",
      userId: "user-1",
    });
    await expect(
      activateCustomerByLinkAction({ token: TOKEN }),
    ).rejects.toSatisfy(isRedirectError);
    expect(rateLimit).toHaveBeenCalledWith(
      "customer-activate:1.2.3.4",
      20,
      3600,
    );
    expect(createSessionForUser).toHaveBeenCalledWith("user-1", {
      customer: true,
    });
    expect(audit).toHaveBeenCalledWith(
      expect.objectContaining({
        actorId: "user-1",
        action: "customer.activate_link",
        entityId: "cust-1",
      }),
    );
  });

  it("refuse un jeton invalide avec la même réponse", async () => {
    vi.mocked(consumeCustomerActivationToken).mockResolvedValue(null);
    await expect(
      activateCustomerByLinkAction({ token: TOKEN }),
    ).resolves.toEqual({ ok: false, reason: "INVALID" });
    expect(createSessionForUser).not.toHaveBeenCalled();
  });

  it("refuse un champ inconnu", async () => {
    await expect(
      activateCustomerByLinkAction({ token: TOKEN, extra: true }),
    ).resolves.toEqual({ ok: false, reason: "INVALID" });
    expect(consumeCustomerActivationToken).not.toHaveBeenCalled();
  });

  it("refuse au-delà du rate limit", async () => {
    vi.mocked(rateLimit).mockRejectedValue(new Error("RATE_LIMIT"));
    await expect(
      activateCustomerByLinkAction({ token: TOKEN }),
    ).resolves.toEqual({ ok: false, reason: "RATE_LIMIT" });
    expect(consumeCustomerActivationToken).not.toHaveBeenCalled();
  });
});
