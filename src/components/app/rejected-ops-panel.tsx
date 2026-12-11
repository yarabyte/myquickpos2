"use client";

import { useEffect, useState } from "react";
import { listRejectedOutbox } from "@/offline/outbox";
import { getOfflineDb, type LocalOutboxRow } from "@/offline/db";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { fr } from "@/i18n/fr";

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
};

export function RejectedOpsPanel({ open, onOpenChange }: Props) {
  const [rows, setRows] = useState<LocalOutboxRow[]>([]);

  useEffect(() => {
    if (!open) return;
    void listRejectedOutbox().then(setRows);
  }, [open]);

  async function dismiss(id: string) {
    const db = getOfflineDb();
    await db.outbox.update(id, { status: "done" });
    setRows((prev) => prev.filter((r) => r.id !== id));
  }

  async function retry(id: string, nextAttemptAt: number) {
    const db = getOfflineDb();
    const row = await db.outbox.get(id);
    if (row) {
      const { lastError: _ignored, ...rest } = row;
      void _ignored;
      await db.outbox.put({
        ...rest,
        status: "pending",
        attempts: 0,
        nextAttemptAt,
      });
    }
    setRows((prev) => prev.filter((r) => r.id !== id));
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>{fr.offline.rejectedTitle}</DialogTitle>
        </DialogHeader>
        <ul className="max-h-80 space-y-3 overflow-y-auto text-sm">
          {rows.length === 0 ? (
            <li className="text-muted-foreground">{fr.common.empty}</li>
          ) : (
            rows.map((row) => (
              <li
                key={row.id}
                className="rounded-md border border-border p-3 space-y-2"
              >
                <div className="font-medium">{row.type}</div>
                <div className="text-muted-foreground break-all">
                  {row.lastError ?? fr.common.error}
                </div>
                <div className="flex gap-2">
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => {
                      const nextAttemptAt = Date.now();
                      void retry(row.id, nextAttemptAt);
                    }}
                  >
                    {fr.common.retry}
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => void dismiss(row.id)}
                  >
                    {fr.offline.dismiss}
                  </Button>
                </div>
              </li>
            ))
          )}
        </ul>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            {fr.common.back}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
