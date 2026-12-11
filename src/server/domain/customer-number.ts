export function formatCustomerNumber(
  sequence: number,
  prefix = "MQ",
  width = 5,
): string {
  if (!Number.isInteger(sequence) || sequence < 1) {
    throw new Error("INVALID_SEQUENCE");
  }
  if (!/^[A-Z]{1,4}$/.test(prefix)) {
    throw new Error("INVALID_PREFIX");
  }
  return `${prefix}-${String(sequence).padStart(width, "0")}`;
}

export function parseCustomerNumber(
  value: string,
): { prefix: string; sequence: number } | null {
  const match = /^([A-Z]{1,4})-(\d{1,8})$/.exec(value.trim().toUpperCase());
  if (!match) {
    return null;
  }
  const prefix = match[1];
  const seqRaw = match[2];
  if (!prefix || !seqRaw) {
    return null;
  }
  const sequence = Number.parseInt(seqRaw, 10);
  if (!Number.isInteger(sequence) || sequence < 1) {
    return null;
  }
  return { prefix, sequence };
}
