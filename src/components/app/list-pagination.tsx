"use client";

import { Button } from "@/components/ui/button";
import { fr } from "@/i18n/fr";
import {
  ADMIN_PAGE_SIZE,
  pageCount,
  pageRange,
} from "@/server/domain/pagination";

type Props = {
  page: number;
  total: number;
  disabled?: boolean;
  pageSize?: number;
  onPageChange: (page: number) => void;
};

export function ListPagination({
  page,
  total,
  disabled,
  pageSize = ADMIN_PAGE_SIZE,
  onPageChange,
}: Props) {
  if (total <= pageSize) return null;

  const pages = pageCount(total, pageSize);
  const range = pageRange(page, total, pageSize);

  return (
    <nav
      className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between"
      aria-label={fr.common.pagination}
    >
      <p className="text-muted-foreground text-sm tabular-nums">
        {fr.common.pageRange
          .replace("{from}", String(range.from))
          .replace("{to}", String(range.to))
          .replace("{total}", String(total))}
      </p>
      <div className="flex items-center gap-2">
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={disabled || page <= 1}
          onClick={() => onPageChange(page - 1)}
        >
          {fr.common.previous}
        </Button>
        <p className="text-sm tabular-nums">
          {fr.common.pageStatus
            .replace("{page}", String(page))
            .replace("{pages}", String(pages))}
        </p>
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={disabled || page >= pages}
          onClick={() => onPageChange(page + 1)}
        >
          {fr.common.next}
        </Button>
      </div>
    </nav>
  );
}
