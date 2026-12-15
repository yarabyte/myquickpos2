"use client";

import {
  DndContext,
  KeyboardSensor,
  PointerSensor,
  closestCenter,
  type DragEndEvent,
  useSensor,
  useSensors,
} from "@dnd-kit/core";
import {
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { GripVertical, Trash2 } from "lucide-react";
import { MoneyDisplay } from "@/components/app/money-display";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { fr } from "@/i18n/fr";
import { formatMoney } from "@/lib/money";
import { cn } from "@/lib/utils";
import {
  applyCatalogProductToLine,
  filterCatalogProducts,
  quoteDraftLineTotalTtc,
  reorderQuoteLines,
  setQuoteLineLabel,
  type CatalogProductHit,
  type QuoteLineDraft,
} from "@/server/domain/quote-lines";

type QuoteLinesEditorProps = {
  lines: QuoteLineDraft[];
  catalog: CatalogProductHit[];
  activeLineId: string | null;
  onActiveLineIdChange: (id: string | null) => void;
  /** Clear active line only if it still matches (blur race). */
  onActiveLineBlur: (clientId: string) => void;
  onChange: (lines: QuoteLineDraft[]) => void;
};

function SortableQuoteLine({
  line,
  catalog,
  isActive,
  canDelete,
  onActivate,
  onBlurClear,
  onUpdate,
  onPick,
  onRemove,
}: {
  line: QuoteLineDraft;
  catalog: CatalogProductHit[];
  isActive: boolean;
  canDelete: boolean;
  onActivate: () => void;
  onBlurClear: () => void;
  onUpdate: (next: QuoteLineDraft) => void;
  onPick: (product: CatalogProductHit) => void;
  onRemove: () => void;
}) {
  const {
    attributes,
    listeners,
    setNodeRef,
    setActivatorNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: line.clientId });

  const suggestions = isActive
    ? filterCatalogProducts(catalog, line.label)
    : [];
  const lineTotal = quoteDraftLineTotalTtc(line);

  return (
    <div
      ref={setNodeRef}
      style={{
        transform: CSS.Transform.toString(transform),
        transition,
      }}
      className={cn(
        "border-border bg-background rounded-xl border p-3 shadow-sm transition-shadow",
        isDragging && "border-primary/40 z-10 shadow-md ring-1 ring-primary/20",
      )}
    >
      <div className="grid gap-2 sm:grid-cols-[auto_minmax(0,1fr)_4.5rem_7.5rem_6.5rem_auto] sm:items-start">
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="text-muted-foreground hover:text-foreground mt-0.5 cursor-grab touch-none active:cursor-grabbing"
          ref={setActivatorNodeRef}
          aria-label={fr.companies.reorderLine}
          {...attributes}
          {...listeners}
        >
          <GripVertical className="size-4" />
        </Button>

        <div className="relative min-w-0">
          <Input
            placeholder={fr.catalog.searchProducts}
            value={line.label}
            onChange={(e) => {
              onUpdate(setQuoteLineLabel(line, e.target.value));
              onActivate();
            }}
            onFocus={onActivate}
            onBlur={() => {
              window.setTimeout(onBlurClear, 150);
            }}
            aria-label={fr.companies.lineLabel}
            aria-autocomplete="list"
            aria-expanded={suggestions.length > 0}
            required
          />
          {line.productId ? (
            <p className="text-muted-foreground mt-1 text-[11px]">
              {fr.companies.fromCatalog}
            </p>
          ) : null}
          {suggestions.length > 0 ? (
            <ul
              className="border-border bg-card absolute z-20 mt-1 max-h-48 w-full divide-y overflow-y-auto rounded-xl border shadow-md"
              role="listbox"
              aria-label={fr.companies.pickProduct}
            >
              {suggestions.map((product) => (
                <li key={product.id}>
                  <button
                    type="button"
                    className="hover:bg-muted/50 flex w-full items-center justify-between gap-3 px-3 py-2.5 text-left text-sm transition-colors"
                    onMouseDown={(e) => {
                      e.preventDefault();
                      onPick(product);
                    }}
                  >
                    <span className="min-w-0 truncate font-medium">
                      {product.name}
                    </span>
                    <span className="text-muted-foreground shrink-0 tabular-nums">
                      {formatMoney(product.priceTtc)}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          ) : isActive &&
            line.label.trim().length >= 1 &&
            catalog.length > 0 &&
            !line.productId ? (
            <p className="text-muted-foreground mt-1 text-xs">
              {fr.companies.noCatalogProducts}
            </p>
          ) : null}
        </div>

        <Input
          inputMode="numeric"
          placeholder={fr.companies.lineQty}
          value={line.qty}
          onChange={(e) => {
            onUpdate({ ...line, qty: e.target.value });
          }}
          aria-label={fr.companies.lineQty}
          required
        />
        <Input
          inputMode="numeric"
          placeholder={fr.companies.lineUnitPrice}
          value={line.unitPrice}
          onChange={(e) => {
            onUpdate({ ...line, unitPrice: e.target.value });
          }}
          aria-label={fr.companies.lineUnitPrice}
          required
        />

        <div
          className="flex h-9 items-center justify-end tabular-nums sm:px-1"
          aria-live="polite"
        >
          <MoneyDisplay amount={lineTotal} size="sm" />
        </div>

        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="text-muted-foreground hover:text-destructive"
          disabled={!canDelete}
          aria-label={fr.common.delete}
          onClick={onRemove}
        >
          <Trash2 className="size-4" />
        </Button>
      </div>
    </div>
  );
}

export function QuoteLinesEditor({
  lines,
  catalog,
  activeLineId,
  onActiveLineIdChange,
  onActiveLineBlur,
  onChange,
}: QuoteLinesEditorProps) {
  const sensors = useSensors(
    useSensor(PointerSensor, {
      activationConstraint: { distance: 6 },
    }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    }),
  );

  function handleDragEnd(event: DragEndEvent) {
    const { active, over } = event;
    if (!over || active.id === over.id) return;
    onChange(reorderQuoteLines(lines, String(active.id), String(over.id)));
  }

  return (
    <div className="space-y-2">
      <div className="text-muted-foreground hidden gap-2 px-3 text-xs font-medium tracking-wide uppercase sm:grid sm:grid-cols-[auto_minmax(0,1fr)_4.5rem_7.5rem_6.5rem_auto] sm:px-0">
        <span className="w-9" aria-hidden />
        <span>{fr.companies.lineLabel}</span>
        <span>{fr.companies.lineQtyShort}</span>
        <span>{fr.companies.lineUnitPriceShort}</span>
        <span className="text-right">{fr.companies.lineTotalShort}</span>
        <span className="w-9" aria-hidden />
      </div>

      <DndContext
        sensors={sensors}
        collisionDetection={closestCenter}
        onDragEnd={handleDragEnd}
      >
        <SortableContext
          items={lines.map((line) => line.clientId)}
          strategy={verticalListSortingStrategy}
        >
          <div
            className="space-y-2"
            role="list"
            aria-label={fr.companies.quoteLines}
          >
            {lines.map((line) => (
              <SortableQuoteLine
                key={line.clientId}
                line={line}
                catalog={catalog}
                isActive={activeLineId === line.clientId}
                canDelete={lines.length > 1}
                onActivate={() => {
                  onActiveLineIdChange(line.clientId);
                }}
                onBlurClear={() => {
                  onActiveLineBlur(line.clientId);
                }}
                onUpdate={(next) => {
                  onChange(
                    lines.map((item) =>
                      item.clientId === line.clientId ? next : item,
                    ),
                  );
                }}
                onPick={(product) => {
                  onChange(
                    lines.map((item) =>
                      item.clientId === line.clientId
                        ? applyCatalogProductToLine(item, product)
                        : item,
                    ),
                  );
                  onActiveLineIdChange(null);
                }}
                onRemove={() => {
                  onChange(
                    lines.filter((item) => item.clientId !== line.clientId),
                  );
                  onActiveLineIdChange(null);
                }}
              />
            ))}
          </div>
        </SortableContext>
      </DndContext>
    </div>
  );
}
