import { describe, expect, it } from "vitest";
import {
  GIFT_TRANSFER_DAYS,
  VOUCHER_VALIDITY_DAYS,
  extractVoucherLookup,
  generateVoucherDisplayCode,
  normalizeVoucherDisplayCode,
} from "@/server/domain/voucher-code";

describe("voucher-code", () => {
  it("fixe la validité des bons et cadeaux à 30 jours", () => {
    expect(VOUCHER_VALIDITY_DAYS).toBe(30);
    expect(GIFT_TRANSFER_DAYS).toBe(30);
  });

  it("génère un code lisible XXXX-XXXX sans caractères ambigus", () => {
    const code = generateVoucherDisplayCode();
    expect(code).toMatch(
      /^[23456789ABCDEFGHJKLMNPQRSTUVWXYZ]{4}-[23456789ABCDEFGHJKLMNPQRSTUVWXYZ]{4}$/,
    );
  });

  it("normalise un code saisi avec espaces ou minuscules", () => {
    expect(normalizeVoucherDisplayCode(" ab12 cd34 ")).toBe("AB12-CD34");
    expect(normalizeVoucherDisplayCode("AB12-CD34")).toBe("AB12-CD34");
  });

  it("extrait le jeton d’un lien cadeau scanné", () => {
    expect(
      extractVoucherLookup("https://ojamila.com/c/gift/BlBpVcVggHAiuss3Nf2Ziw"),
    ).toEqual({ kind: "gift", value: "BlBpVcVggHAiuss3Nf2Ziw" });
  });

  it("extrait un code court ou un jeton QR", () => {
    expect(extractVoucherLookup("ab12-cd34")).toEqual({
      kind: "code",
      value: "AB12-CD34",
    });
    expect(extractVoucherLookup("BlBpVcVggHAiuss3Nf2Ziw")).toEqual({
      kind: "token",
      value: "BlBpVcVggHAiuss3Nf2Ziw",
    });
  });
});
