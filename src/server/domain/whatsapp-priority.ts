export const WhatsAppPriority = {
  OTP: 9,
  TRANSACTIONAL: 7,
  LOYALTY: 5,
  CAMPAIGN: 1,
} as const;

export type WhatsAppPriorityLevel =
  (typeof WhatsAppPriority)[keyof typeof WhatsAppPriority];

export type QueuedMessageLike = {
  id: string;
  priority: number;
  createdAt: Date | number;
};

/** Higher priority first; FIFO within the same priority. */
export function compareByPriorityThenFifo(
  a: QueuedMessageLike,
  b: QueuedMessageLike,
): number {
  if (a.priority !== b.priority) {
    return b.priority - a.priority;
  }
  const aAt =
    typeof a.createdAt === "number" ? a.createdAt : a.createdAt.getTime();
  const bAt =
    typeof b.createdAt === "number" ? b.createdAt : b.createdAt.getTime();
  return aAt - bAt;
}

export function sortByPriorityThenFifo<T extends QueuedMessageLike>(
  items: readonly T[],
): T[] {
  return [...items].sort(compareByPriorityThenFifo);
}
