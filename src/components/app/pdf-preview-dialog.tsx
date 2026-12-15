"use client";

import { Download } from "lucide-react";
import { useEffect, useMemo } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { fr } from "@/i18n/fr";
import { downloadPdfBase64, pdfBase64ToObjectUrl } from "@/lib/pdf-client";

type PdfPreviewDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  /** Base64 PDF body; null while loading or on error. */
  base64: string | null;
  filename: string | null;
  loading?: boolean;
  error?: boolean;
};

export function PdfPreviewDialog({
  open,
  onOpenChange,
  title,
  base64,
  filename,
  loading = false,
  error = false,
}: PdfPreviewDialogProps) {
  const objectUrl = useMemo(() => {
    if (!open || !base64) return null;
    return pdfBase64ToObjectUrl(base64);
  }, [open, base64]);

  useEffect(() => {
    return () => {
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [objectUrl]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex h-[min(96vh,1100px)] w-[min(96vw,1200px)] max-w-[min(96vw,1200px)] flex-col gap-3 p-3 sm:max-w-[min(96vw,1200px)] sm:p-4">
        <DialogHeader className="shrink-0 pr-8">
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription className="sr-only">
            {fr.companies.pdfPreviewDescription}
          </DialogDescription>
        </DialogHeader>

        <div className="border-border bg-muted/30 min-h-0 flex-1 overflow-hidden rounded-lg border">
          {loading || (!error && !objectUrl) ? (
            <div className="flex h-full flex-col gap-3 p-6">
              <Skeleton className="h-8 w-1/3" />
              <Skeleton className="h-4 w-2/3" />
              <Skeleton className="mt-4 h-full min-h-64 w-full" />
            </div>
          ) : error || !objectUrl ? (
            <div className="text-muted-foreground flex h-full items-center justify-center p-8 text-sm">
              {fr.common.error}
            </div>
          ) : (
            <iframe
              title={title}
              src={`${objectUrl}#view=FitH`}
              className="h-full min-h-[70vh] w-full bg-white"
            />
          )}
        </div>

        <DialogFooter className="shrink-0 sm:justify-between">
          <Button
            type="button"
            variant="outline"
            disabled={!base64 || !filename || loading}
            onClick={() => {
              if (!base64 || !filename) return;
              downloadPdfBase64(base64, filename);
            }}
          >
            <Download className="size-4" aria-hidden />
            {fr.companies.downloadPdf}
          </Button>
          <Button
            type="button"
            variant="secondary"
            onClick={() => {
              onOpenChange(false);
            }}
          >
            {fr.common.close}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
