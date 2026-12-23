import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { actionRegistry } from "@/app/actions/index";

/**
 * Server Actions intentionally outside createAction (own Zod + auth path).
 * New raw exports must be added here deliberately (M1).
 */
const ALLOWLIST_RAW_ACTIONS = new Set([
  "requestStaffOtpAction",
  "verifyStaffOtpAction",
  "verifyRecoveryCodeAction",
  "logoutAction",
  "setDeviceCookie",
  "verifyPinAction",
  "isSetupRequired",
  "requestSetupOtpAction",
  "completeSetupAction",
  "pairDeviceAction",
  "requestCustomerOtpAction",
  "verifyCustomerLoginAction",
  "completeCustomerSignupAction",
  "activateCustomerByLinkAction",
  "getCustomerMeAction",
  "updateMyProfileAction",
  "updateMyConsentsAction",
  "deleteMyAccountAction",
  "logoutCustomerAction",
  "getMyLoyaltyAction",
  "reserveVouchersAction",
  "offerGiftAction",
  "cancelGiftAction",
  "acceptGiftAction",
  "acceptIncomingGiftAction",
  "peekGiftAction",
  "getPublicQuote",
  "acceptPublicQuoteAction",
  "collectPaymentsAction",
]);

describe("deny by default — registry actions", () => {
  it("chaque action createAction a une permission déclarée", () => {
    expect(actionRegistry.length).toBeGreaterThan(0);
    for (const action of actionRegistry) {
      expect(action.meta.registered).toBe(true);
      expect(typeof action.meta.permission).toBe("string");
      expect(action.meta.permission.length).toBeGreaterThan(0);
    }
  });

  it("tout export async de src/app/actions est createAction ou allowlist", () => {
    const dir = join(process.cwd(), "src/app/actions");
    const files = readdirSync(dir).filter(
      (f) => f.endsWith(".ts") && f !== "index.ts",
    );
    const rawExports: string[] = [];
    for (const file of files) {
      const src = readFileSync(join(dir, file), "utf8");
      const matches = src.matchAll(/export async function ([A-Za-z0-9_]+)/g);
      for (const m of matches) {
        if (m[1]) rawExports.push(m[1]);
      }
    }
    for (const name of rawExports) {
      expect(
        ALLOWLIST_RAW_ACTIONS.has(name),
        `${name} hors createAction sans allowlist`,
      ).toBe(true);
    }
  });
});
