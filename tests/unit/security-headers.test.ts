import { describe, expect, it } from "vitest";
import {
  buildContentSecurityPolicy,
  getStaticSecurityHeaders,
} from "@/lib/security-headers";

describe("security headers", () => {
  it("inclut le nonce dans la CSP", () => {
    const csp = buildContentSecurityPolicy("abc123", { isDev: false });
    expect(csp).toContain("'nonce-abc123'");
    expect(csp).toContain("frame-ancestors 'none'");
    expect(csp).toContain("frame-src 'self' blob:");
    expect(csp).toContain("worker-src 'self'");
    expect(csp).not.toContain("unsafe-eval");
    expect(csp).toContain("upgrade-insecure-requests");
  });

  it("autorise unsafe-eval uniquement en développement", () => {
    const dev = buildContentSecurityPolicy("abc123", { isDev: true });
    const prod = buildContentSecurityPolicy("abc123", { isDev: false });
    expect(dev).toContain("'unsafe-eval'");
    expect(prod).not.toContain("unsafe-eval");
  });

  it("n'impose pas HTTPS en développement (local HTTP)", () => {
    const csp = buildContentSecurityPolicy("abc123", { isDev: true });
    expect(csp).not.toContain("upgrade-insecure-requests");
    const keys = getStaticSecurityHeaders({ isDev: true }).map((h) => h.key);
    expect(keys).not.toContain("Strict-Transport-Security");
  });

  it("définit HSTS et Permissions-Policy caméra en production", () => {
    const headers = getStaticSecurityHeaders({ isDev: false });
    const keys = headers.map((h) => h.key);
    expect(keys).toContain("Strict-Transport-Security");
    expect(keys).toContain("Permissions-Policy");
    const permissions = headers.find((h) => h.key === "Permissions-Policy");
    expect(permissions?.value).toContain("camera=(self)");
  });
});
