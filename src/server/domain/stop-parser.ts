const STOP_PATTERNS = [
  /^\s*stop\s*$/i,
  /^\s*arr[eê]t\s*$/i,
  /^\s*unsubscribe\s*$/i,
  /^\s*stop\s+all\s*$/i,
];

/** True if inbound WhatsApp body is a marketing opt-out keyword. */
export function isStopMessage(body: string): boolean {
  const normalized = body.replace(/\u00a0/g, " ").trim();
  if (!normalized) {
    return false;
  }
  return STOP_PATTERNS.some((re) => re.test(normalized));
}
