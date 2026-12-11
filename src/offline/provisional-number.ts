/** Offline provisional ticket number: T-<station>-<seq> */
export function formatProvisionalNumber(
  stationCode: string,
  seq: number,
): string {
  const safe = stationCode.replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 12) || "POS";
  return `T-${safe}-${String(seq).padStart(4, "0")}`;
}

export function parseProvisionalNumber(
  value: string,
): { station: string; seq: number } | null {
  const match = /^T-([A-Za-z0-9_-]+)-(\d+)$/.exec(value);
  if (!match) return null;
  const station = match[1];
  const seqRaw = match[2];
  if (!station || !seqRaw) return null;
  return { station, seq: Number.parseInt(seqRaw, 10) };
}
