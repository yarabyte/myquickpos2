import { describe, expect, it } from "vitest";
import {
  buildCustomerActivationLink,
  buildCustomerSpaceLink,
  buildExpressWelcomeMessage,
  sanitizeWhatsAppFragment,
} from "@/server/domain/customer-activation";

describe("customer-activation", () => {
  it("construit un lien d’activation avec jeton opaque", () => {
    expect(
      buildCustomerActivationLink(
        "http://192.168.1.103:3000/",
        "tok_abc-XYZ_123",
      ),
    ).toBe("http://192.168.1.103:3000/c/activer/tok_abc-XYZ_123");
  });

  it("conserve le lien téléphone pour le repli OTP", () => {
    expect(
      buildCustomerSpaceLink("http://192.168.1.103:3000/", "+237695606060"),
    ).toBe("http://192.168.1.103:3000/c?p=%2B237695606060");
  });

  it("rédige un message avec prénom, n° client et lien sans demander de code", () => {
    const body = buildExpressWelcomeMessage({
      firstName: "Christiane",
      restaurantName: "Le Buffet Douala",
      customerNumber: "MQ-00002",
      link: "http://example.com/c/activer/secret-token",
    });
    expect(body).toContain("Bonjour Christiane,");
    expect(body).toContain("Le Buffet Douala");
    expect(body).toContain("MQ-00002");
    expect(body).toContain("http://example.com/c/activer/secret-token");
    expect(body.toLowerCase()).not.toContain("code");
    expect(body).not.toContain("\n\n\n");
  });

  it("assainit les fragments WhatsApp", () => {
    expect(sanitizeWhatsAppFragment("A\nB\tC  D", 10)).toBe("A B C D");
    expect(sanitizeWhatsAppFragment("x".repeat(50), 8)).toHaveLength(8);
  });
});
