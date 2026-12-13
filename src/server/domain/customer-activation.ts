/**
 * Welcome WhatsApp body + deep link for express-created customers.
 * Keep copy plain (no HTML); variables are escaped for WhatsApp text.
 */

export const CUSTOMER_ACTIVATION_TTL_MS = 7 * 24 * 60 * 60 * 1000;

export function sanitizeWhatsAppFragment(
  value: string,
  maxLen: number,
): string {
  return value
    .replace(/[\r\n\t]+/g, " ")
    .replace(/\s{2,}/g, " ")
    .trim()
    .slice(0, maxLen);
}

export function buildCustomerSpaceLink(
  appUrl: string,
  phoneE164: string,
): string {
  const base = appUrl.replace(/\/$/, "");
  const params = new URLSearchParams({ p: phoneE164 });
  return `${base}/c?${params.toString()}`;
}

export function buildCustomerActivationLink(
  appUrl: string,
  token: string,
): string {
  const base = appUrl.replace(/\/$/, "");
  return `${base}/c/activer/${encodeURIComponent(token)}`;
}

export function buildExpressWelcomeMessage(input: {
  firstName: string;
  restaurantName: string;
  customerNumber: string | null;
  link: string;
}): string {
  const prenom = sanitizeWhatsAppFragment(input.firstName, 40) || "Client";
  const resto =
    sanitizeWhatsAppFragment(input.restaurantName, 80) || "MyQuickPOS";
  const numberLine = input.customerNumber
    ? `\nVotre n° client : ${sanitizeWhatsAppFragment(input.customerNumber, 20)}`
    : "";

  return [
    `Bonjour ${prenom},`,
    "",
    `Bienvenue chez ${resto}.${numberLine}`,
    "",
    "Ouvrez ce lien pour accéder à votre espace client :",
    input.link,
  ].join("\n");
}
