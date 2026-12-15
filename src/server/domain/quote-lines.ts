export const DEFAULT_QUOTE_VAT_BPS = 1925;

export type QuoteLineDraft = {
  label: string;
  qty: string;
  unitPrice: string;
  vatRateBp: number;
  productId?: string;
};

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
      label,
      qty: line.qty,
      unitPrice: line.unitPrice,
      vatRateBp: line.vatRateBp,
    };
  }
  return { ...line, label };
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
    label: line.label,
    qty: String(line.qty),
    unitPrice: String(line.unitPrice),
    vatRateBp: line.vatRateBp ?? DEFAULT_QUOTE_VAT_BPS,
    ...(line.productId ? { productId: line.productId } : {}),
  }));
}
