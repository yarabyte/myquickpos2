import { describe, expect, it } from "vitest";
import { hasStaffSessionCookie } from "@/lib/session-cookie";

function jar(entries: Record<string, string>) {
  return {
    get(name: string) {
      const value = entries[name];
      return value === undefined ? undefined : { value };
    },
  };
}

describe("hasStaffSessionCookie", () => {
  it("refuse l’accès protégé sans cookie de session", () => {
    expect(hasStaffSessionCookie(jar({}))).toBe(false);
  });

  it("accepte le cookie Better Auth en développement", () => {
    expect(
      hasStaffSessionCookie(jar({ "better-auth.session_token": "tok.sig" })),
    ).toBe(true);
  });

  it("accepte le cookie __Secure- posé en HTTPS production", () => {
    expect(
      hasStaffSessionCookie(
        jar({ "__Secure-better-auth.session_token": "tok.sig" }),
      ),
    ).toBe(true);
  });

  it("ignore un cookie de session vide", () => {
    expect(
      hasStaffSessionCookie(jar({ "__Secure-better-auth.session_token": "" })),
    ).toBe(false);
  });
});
