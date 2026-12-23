import { describe, expect, it } from "vitest";
import {
  uniqueVoucherTokensFromLines,
  voucherPublicTokenFromOptions,
} from "@/server/domain/voucher-order-tokens";

describe("jetons bons sur les lignes", () => {
  it("lit le jeton public d’une ligne", () => {
    expect(
      voucherPublicTokenFromOptions({ voucherPublicToken: " tok-abc " }),
    ).toBe("tok-abc");
  });

  it("ignore une option vide ou invalide", () => {
    expect(voucherPublicTokenFromOptions(null)).toBeNull();
    expect(
      voucherPublicTokenFromOptions({ voucherPublicToken: "" }),
    ).toBeNull();
    expect(voucherPublicTokenFromOptions({ other: "x" })).toBeNull();
  });

  it("déduplique les jetons et ignore les lignes annulées", () => {
    expect(
      uniqueVoucherTokensFromLines([
        { status: "SENT", options: { voucherPublicToken: "aaa" } },
        { status: "VOIDED", options: { voucherPublicToken: "bbb" } },
        { status: "SENT", options: { voucherPublicToken: "aaa" } },
        { status: "DRAFT", options: { voucherPublicToken: "ccc" } },
        { status: "SENT", options: null },
      ]),
    ).toEqual(["aaa", "ccc"]);
  });
});
