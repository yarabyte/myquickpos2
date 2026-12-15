export const DEFAULT_QUOTE_VAT_BPS = 1925;

export type QuoteLineDraft = {
  /** Stable client key for drag-and-drop / React lists (not persisted). */
  clientId: string;
  label: string;
  qty: string;
  unitPrice: string;
  vatRateBp: number;
  productId?: string;
};

export function newQuoteLineClientId(): string {
  return crypto.randomUUID();
}

export type CatalogProductHit = {
  id: string;
  name: string;
  priceTtc: number;
  vatRateBp: number;
  isAvailable: boolean;
};

export type QuoteLinePayload = {
  label: string;
  qty: number;
  unitPrice: number;
  vatRateBp: number;
  productId?: string;
};

export function emptyQuoteLineDraft(): QuoteLineDraft {
  return {
    clientId: newQuoteLineClientId(),
    label: "",
    qty: "1",
    unitPrice: "",
    vatRateBp: DEFAULT_QUOTE_VAT_BPS,
  };
}

export function applyCatalogProductToLine(
  line: QuoteLineDraft,
  product: CatalogProductHit,
): QuoteLineDraft {
  return {
    ...line,
    label: product.name,
    unitPrice: String(product.priceTtc),
    vatRateBp: product.vatRateBp,
    productId: product.id,
    qty: line.qty.trim() ? line.qty : "1",
  };
}

/** Manual label edit clears the catalog link. */
export function setQuoteLineLabel(
  line: QuoteLineDraft,
  label: string,
): QuoteLineDraft {
  if (line.productId !== undefined && label !== line.label) {
    return {
      clientId: line.clientId,
      label,
      qty: line.qty,
      unitPrice: line.unitPrice,
      vatRateBp: line.vatRateBp,
    };
  }
  return { ...line, label };
}

/** Reorder draft lines by clientId (no-op if ids missing or identical). */
export function reorderQuoteLines(
  lines: readonly QuoteLineDraft[],
  activeClientId: string,
  overClientId: string,
): QuoteLineDraft[] {
  if (activeClientId === overClientId) return [...lines];
  const oldIndex = lines.findIndex((l) => l.clientId === activeClientId);
  const newIndex = lines.findIndex((l) => l.clientId === overClientId);
  if (oldIndex < 0 || newIndex < 0) return [...lines];
  const next = [...lines];
  const [moved] = next.splice(oldIndex, 1);
  if (!moved) return [...lines];
  next.splice(newIndex, 0, moved);
  return next;
}

export function filterCatalogProducts(
  products: readonly CatalogProductHit[],
  query: string,
  limit = 8,
): CatalogProductHit[] {
  const q = query.trim().toLowerCase();
  if (q.length < 1) return [];
  const hits: CatalogProductHit[] = [];
  for (const product of products) {
    if (!product.isAvailable) continue;
    if (!product.name.toLowerCase().includes(q)) continue;
    hits.push(product);
    if (hits.length >= limit) break;
  }
  return hits;
}

function parseDraftQty(raw: string): number {
  const qty = Number.parseInt(raw, 10);
  return Number.isFinite(qty) && qty > 0 ? qty : 0;
}

function parseDraftUnitPrice(raw: string): number {
  const price = Number.parseInt(raw, 10);
  return Number.isFinite(price) && price >= 0 ? price : 0;
}

/** Line total TTC while the form is being edited (qty × unit price). */
export function quoteDraftLineTotalTtc(
  line: Pick<QuoteLineDraft, "qty" | "unitPrice">,
): number {
  return parseDraftQty(line.qty) * parseDraftUnitPrice(line.unitPrice);
}

/** Live quote total TTC from draft lines. */
export function quoteDraftTotalTtc(
  lines: readonly Pick<QuoteLineDraft, "qty" | "unitPrice">[],
): number {
  let total = 0;
  for (const line of lines) {
    total += quoteDraftLineTotalTtc(line);
  }
  return total;
}

export function quoteLineDraftsToPayload(
  lines: readonly QuoteLineDraft[],
): QuoteLinePayload[] {
  return lines.map((line) => ({
    label: line.label,
    qty: Number.parseInt(line.qty, 10) || 1,
    unitPrice: Number.parseInt(line.unitPrice, 10) || 0,
    vatRateBp: line.vatRateBp,
    ...(line.productId ? { productId: line.productId } : {}),
  }));
}

export function quoteLinesFromServer(
  lines: ReadonlyArray<{
    label: string;
    qty: number;
    unitPrice: number;
    vatRateBp?: number | null;
    productId?: string | null;
  }>,
): QuoteLineDraft[] {
  if (lines.length === 0) return [emptyQuoteLineDraft()];
  return lines.map((line) => ({
    clientId: newQuoteLineClientId(),
    label: line.label,
    qty: String(line.qty),
    unitPrice: String(line.unitPrice),
    vatRateBp: line.vatRateBp ?? DEFAULT_QUOTE_VAT_BPS,
    ...(line.productId ? { productId: line.productId } : {}),
  }));
}
