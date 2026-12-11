const PARTY_RE = /^Groupe\s+(\d+)$/i;

export type PartySibling = {
  id: string;
  partyLabel: string | null;
  createdAt: Date;
};

/** Display label: null/empty → Groupe 1. */
export function effectivePartyLabel(label: string | null | undefined): string {
  const trimmed = label?.trim();
  return trimmed && trimmed.length > 0 ? trimmed : "Groupe 1";
}

function parseGroupeIndex(label: string | null | undefined): number | null {
  if (!label?.trim()) return null;
  const match = PARTY_RE.exec(label.trim());
  if (!match) return null;
  const n = Number.parseInt(match[1] ?? "0", 10);
  return Number.isFinite(n) && n > 0 ? n : null;
}

function firstFreeIndex(used: ReadonlySet<number>): number {
  let next = 1;
  while (used.has(next)) next += 1;
  return next;
}

/**
 * Assign Groupe N to unlabeled siblings (oldest first), without colliding
 * with existing « Groupe N » labels. Returns only ids that need a write.
 */
export function assignMissingPartyLabels(
  siblings: readonly PartySibling[],
): Map<string, string> {
  const sorted = [...siblings].sort((a, b) => {
    const byTime = a.createdAt.getTime() - b.createdAt.getTime();
    if (byTime !== 0) return byTime;
    return a.id.localeCompare(b.id);
  });

  const used = new Set<number>();
  for (const s of sorted) {
    const n = parseGroupeIndex(s.partyLabel);
    if (n !== null) used.add(n);
  }

  const result = new Map<string, string>();
  for (const s of sorted) {
    if (s.partyLabel?.trim()) continue;
    const n = firstFreeIndex(used);
    used.add(n);
    result.set(s.id, `Groupe ${n}`);
  }
  return result;
}

/**
 * Next auto label for an independent party on the same table.
 * Empty/null labels reserve slots as if backfilled to Groupe 1, 2, …
 */
export function nextPartyLabel(
  existingLabels: readonly (string | null | undefined)[],
): string {
  const used = new Set<number>();
  let unlabeled = 0;
  for (const label of existingLabels) {
    const n = parseGroupeIndex(label);
    if (n !== null) {
      used.add(n);
      continue;
    }
    if (!label?.trim()) unlabeled += 1;
  }
  for (let i = 0; i < unlabeled; i += 1) {
    const n = firstFreeIndex(used);
    used.add(n);
  }
  return `Groupe ${firstFreeIndex(used)}`;
}
