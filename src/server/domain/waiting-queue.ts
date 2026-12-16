/**
 * Groups cashier queue parties by physical table (multi-party cards).
 * Counter / bar orders (no tableId) stay one card per order.
 */

export type WaitingParty = {
  id: string;
  tableId: string | null;
  /** e.g. "T1" or "Comptoir" — without party suffix */
  tableTitle: string;
  partyLabel: string;
  totalTtc: number;
  status: string;
  billRequested: boolean;
  covers: number;
  companyName?: string;
  waiterName?: string;
  sentAtIso?: string;
  hub?: boolean;
};

export type WaitingTableGroup = {
  key: string;
  tableId: string | null;
  tableTitle: string;
  parties: WaitingParty[];
  totalTtc: number;
  covers: number;
  billRequested: boolean;
  hasSent: boolean;
};

export function waitingUrgencyScore(party: {
  billRequested: boolean;
  status: string;
  tableId: string | null;
}): number {
  return (
    Number(party.billRequested) * 4 +
    Number(party.status === "SENT") * 2 +
    Number(!party.tableId)
  );
}

function sentAtMs(iso: string | undefined): number {
  if (!iso) return Number.POSITIVE_INFINITY;
  const t = Date.parse(iso);
  return Number.isFinite(t) ? t : Number.POSITIVE_INFINITY;
}

function compareParties(a: WaitingParty, b: WaitingParty): number {
  const byScore = waitingUrgencyScore(b) - waitingUrgencyScore(a);
  if (byScore !== 0) return byScore;
  return sentAtMs(a.sentAtIso) - sentAtMs(b.sentAtIso);
}

function groupKey(party: WaitingParty): string {
  return party.tableId ?? `solo:${party.id}`;
}

/** Collapse parties sharing a tableId into one queue card. */
export function groupWaitingByTable(
  parties: readonly WaitingParty[],
): WaitingTableGroup[] {
  const buckets = new Map<string, WaitingParty[]>();
  for (const party of parties) {
    const key = groupKey(party);
    const list = buckets.get(key);
    if (list) list.push(party);
    else buckets.set(key, [party]);
  }

  const groups: WaitingTableGroup[] = [];
  for (const [key, list] of buckets) {
    const sorted = [...list].sort(compareParties);
    const first = sorted[0];
    if (!first) continue;
    groups.push({
      key,
      tableId: first.tableId,
      tableTitle: first.tableTitle,
      parties: sorted,
      totalTtc: sorted.reduce((sum, p) => sum + p.totalTtc, 0),
      covers: sorted.reduce((sum, p) => sum + p.covers, 0),
      billRequested: sorted.some((p) => p.billRequested),
      hasSent: sorted.some((p) => p.status === "SENT"),
    });
  }

  groups.sort((a, b) => {
    const scoreA = Math.max(...a.parties.map(waitingUrgencyScore));
    const scoreB = Math.max(...b.parties.map(waitingUrgencyScore));
    if (scoreB !== scoreA) return scoreB - scoreA;
    const earliestA = Math.min(...a.parties.map((p) => sentAtMs(p.sentAtIso)));
    const earliestB = Math.min(...b.parties.map((p) => sentAtMs(p.sentAtIso)));
    return earliestA - earliestB;
  });

  return groups;
}
