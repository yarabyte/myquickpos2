import { describe, expect, it } from "vitest";
import {
  BILL_REQUEST_REMIND_MS,
  shouldRemindBillRequest,
} from "@/server/domain/bill-alert";

describe("shouldRemindBillRequest", () => {
  it("ne rappelle pas avant 3 minutes", () => {
    expect(
      shouldRemindBillRequest({
        lastAlertAtMs: 1_000,
        nowMs: 1_000 + BILL_REQUEST_REMIND_MS - 1,
      }),
    ).toBe(false);
  });

  it("rappelle à partir de 3 minutes", () => {
    expect(
      shouldRemindBillRequest({
        lastAlertAtMs: 1_000,
        nowMs: 1_000 + BILL_REQUEST_REMIND_MS,
      }),
    ).toBe(true);
  });
});
