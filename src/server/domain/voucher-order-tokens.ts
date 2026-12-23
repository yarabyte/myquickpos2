export function voucherPublicTokenFromOptions(options: unknown): string | null {
  if (!options || typeof options !== "object") return null;
  const token = (options as { voucherPublicToken?: unknown })
    .voucherPublicToken;
  if (typeof token !== "string") return null;
  const trimmed = token.trim();
  return trimmed.length > 0 ? trimmed : null;
}

export function uniqueVoucherTokensFromLines(
  lines: readonly { status: string; options: unknown }[],
): string[] {
  const tokens: string[] = [];
  const seen = new Set<string>();
  for (const line of lines) {
    if (line.status === "VOIDED") continue;
    const token = voucherPublicTokenFromOptions(line.options);
    if (!token || seen.has(token)) continue;
    seen.add(token);
    tokens.push(token);
  }
  return tokens;
}
