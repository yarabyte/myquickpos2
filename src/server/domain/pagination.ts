export const ADMIN_PAGE_SIZE = 20;

export function pageCount(
  total: number,
  pageSize: number = ADMIN_PAGE_SIZE,
): number {
  if (total <= 0 || pageSize <= 0) return 1;
  return Math.ceil(total / pageSize);
}

export function clampPage(
  page: number,
  total: number,
  pageSize: number = ADMIN_PAGE_SIZE,
): number {
  const max = pageCount(total, pageSize);
  if (!Number.isFinite(page) || page < 1) return 1;
  return Math.min(Math.floor(page), max);
}

export function pageOffset(
  page: number,
  total: number,
  pageSize: number = ADMIN_PAGE_SIZE,
): number {
  return (clampPage(page, total, pageSize) - 1) * pageSize;
}

export function pageSlice<T>(
  items: readonly T[],
  page: number,
  pageSize: number = ADMIN_PAGE_SIZE,
): T[] {
  const start = pageOffset(page, items.length, pageSize);
  return items.slice(start, start + pageSize);
}

export function pageRange(
  page: number,
  total: number,
  pageSize: number = ADMIN_PAGE_SIZE,
): { from: number; to: number } {
  if (total <= 0) return { from: 0, to: 0 };
  const current = clampPage(page, total, pageSize);
  const from = (current - 1) * pageSize + 1;
  const to = Math.min(current * pageSize, total);
  return { from, to };
}
