/**
 * Welcome WhatsApp body + deep link for express-created customers.
 * Keep copy plain (no HTML); variables are escaped for WhatsApp text.
 */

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
    "Ouvrez votre espace client pour recevoir un code WhatsApp et activer votre compte :",
    input.link,
  ].join("\n");
}
