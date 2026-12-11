import {
  parsePhoneNumberFromString,
  type CountryCode,
} from "libphonenumber-js";

const DEFAULT_COUNTRY: CountryCode = "CM";

export function normalizePhone(
  input: string,
  defaultCountry: CountryCode = DEFAULT_COUNTRY,
): string | null {
  const parsed = parsePhoneNumberFromString(input, defaultCountry);
  if (!parsed || !parsed.isValid()) {
    return null;
  }
  return parsed.format("E.164");
}

export function maskPhone(phone: string): string {
  if (phone.length < 6) {
    return "****";
  }
  return `${phone.slice(0, 4)}…${phone.slice(-2)}`;
}

/**
 * Staff-facing mask, e.g. +237 6•• •• 12 34 (never full number outside fiche).
 */
export function maskPhoneDisplay(phone: string): string {
  const digits = phone.replace(/\D/g, "");
  if (digits.length < 8) {
    return maskPhone(phone);
  }
  const last4 = digits.slice(-4);
  const mid = last4.slice(0, 2);
  const end = last4.slice(2);
  const prefix = phone.startsWith("+")
    ? phone.slice(0, Math.min(4, phone.length))
    : `+${digits.slice(0, 3)}`;
  const firstVisible =
    digits.slice(prefix.replace(/\D/g, "").length)?.[0] ?? "•";
  return `${prefix} ${firstVisible}•• •• ${mid} ${end}`;
}
