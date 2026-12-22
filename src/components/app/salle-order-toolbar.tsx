"use client";

import { ArrowLeft, Minus, Plus, Search, Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { fr } from "@/i18n/fr";

type SalleOrderToolbarProps = {
  tableNumber: number | undefined;
  zoneName?: string | undefined;
  partySuffix: string;
  statusLabel: string;
  search: string;
  covers: number;
  pending: boolean;
  showSwitchParty: boolean;
  onBack: () => void;
  onSearch: (value: string) => void;
  onNewParty: () => void;
  onSwitchParty: () => void;
  onCoversChange: (covers: number) => void;
};

export function SalleOrderToolbar({
  tableNumber,
  zoneName,
  partySuffix,
  statusLabel,
  search,
  covers,
  pending,
  showSwitchParty,
  onBack,
  onSearch,
  onNewParty,
  onSwitchParty,
  onCoversChange,
}: SalleOrderToolbarProps) {
  const tableLabel = `Table ${tableNumber ?? "?"}${partySuffix}`;

  return (
    <header className="flex min-w-0 flex-wrap items-center gap-1 min-[700px]:flex-nowrap">
      <Button
        type="button"
        variant="ghost"
        className="h-11 shrink-0 px-2"
        onClick={onBack}
      >
        <ArrowLeft className="size-4" aria-hidden />
        {fr.common.back}
      </Button>
      <p
        className="shrink-0 text-base font-semibold whitespace-nowrap"
        title={`${tableLabel}${zoneName ? ` · ${zoneName}` : ""} · ${statusLabel}`}
      >
        {tableLabel}
        {zoneName ? <span className="sr-only"> · {zoneName}</span> : null}
        <span className="sr-only"> · {statusLabel}</span>
      </p>
      {showSwitchParty ? (
        <Button
          type="button"
          variant="outline"
          size="icon"
          className="size-11 shrink-0"
          disabled={pending}
          aria-label={fr.salle.switchParty}
          onClick={onSwitchParty}
        >
          <Users className="size-4" aria-hidden />
        </Button>
      ) : null}
      <Button
        type="button"
        variant="secondary"
        className="h-11 shrink-0 px-2"
        disabled={pending}
        aria-label={fr.salle.newParty}
        onClick={onNewParty}
      >
        <Users className="size-4" aria-hidden />
        {fr.salle.partyShort}
      </Button>
      <div className="relative order-last min-w-0 basis-full min-[700px]:order-none min-[700px]:basis-auto min-[700px]:flex-1">
        <Search className="text-muted-foreground pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2" />
        <Input
          value={search}
          onChange={(e) => onSearch(e.target.value)}
          placeholder={fr.common.search}
          aria-label={fr.common.search}
          className="h-11 pl-8 text-base"
        />
      </div>
      <div className="border-border flex shrink-0 items-center rounded-xl border px-0.5">
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="size-10"
          disabled={pending || covers <= 1}
          aria-label={fr.salle.coversFewer}
          onClick={() => onCoversChange(Math.max(1, covers - 1))}
        >
          <Minus className="size-4" />
        </Button>
        <span
          className="min-w-6 text-center text-sm tabular-nums"
          aria-label={fr.salle.coversCount.replace("{n}", String(covers))}
        >
          {covers}
        </span>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="size-10"
          disabled={pending || covers >= 99}
          aria-label={fr.salle.coversMore}
          onClick={() => onCoversChange(Math.min(99, covers + 1))}
        >
          <Plus className="size-4" />
        </Button>
      </div>
    </header>
  );
}
