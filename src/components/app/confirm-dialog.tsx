"use client";

import {
  AlertTriangle,
  CheckCircle2,
  Info,
  type LucideIcon,
} from "lucide-react";
import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { fr } from "@/i18n/fr";
import { cn } from "@/lib/utils";

export type ConfirmTone = "default" | "danger" | "warning" | "info" | "success";

export type ConfirmOptions = {
  title: string;
  description?: string;
  confirmLabel?: string;
  cancelLabel?: string;
  tone?: ConfirmTone;
};

type ConfirmFn = (options: ConfirmOptions) => Promise<boolean>;

type PendingConfirm = ConfirmOptions & {
  open: boolean;
};

const ConfirmContext = createContext<ConfirmFn | null>(null);

const TONE_UI: Record<
  ConfirmTone,
  {
    icon: LucideIcon;
    iconClass: string;
    confirmVariant: "default" | "destructive";
  }
> = {
  default: {
    icon: Info,
    iconClass: "bg-primary/10 text-primary",
    confirmVariant: "default",
  },
  info: {
    icon: Info,
    iconClass: "bg-primary/10 text-primary",
    confirmVariant: "default",
  },
  warning: {
    icon: AlertTriangle,
    iconClass: "bg-amber-500/15 text-amber-700 dark:text-amber-400",
    confirmVariant: "default",
  },
  danger: {
    icon: AlertTriangle,
    iconClass: "bg-destructive/10 text-destructive",
    confirmVariant: "destructive",
  },
  success: {
    icon: CheckCircle2,
    iconClass: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-400",
    confirmVariant: "default",
  },
};

export function useConfirm(): ConfirmFn {
  const ctx = useContext(ConfirmContext);
  if (!ctx) {
    throw new Error("useConfirm doit être utilisé dans ConfirmProvider");
  }
  return ctx;
}

export function ConfirmProvider({ children }: { children: ReactNode }) {
  const [pending, setPending] = useState<PendingConfirm | null>(null);
  const resolverRef = useRef<((value: boolean) => void) | null>(null);

  const close = useCallback((value: boolean) => {
    resolverRef.current?.(value);
    resolverRef.current = null;
    setPending(null);
  }, []);

  const confirm = useCallback((options: ConfirmOptions) => {
    return new Promise<boolean>((resolve) => {
      resolverRef.current?.(false);
      resolverRef.current = resolve;
      setPending({ ...options, open: true });
    });
  }, []);

  const tone = pending?.tone ?? "warning";
  const ui = TONE_UI[tone];
  const Icon = ui.icon;

  const value = useMemo(() => confirm, [confirm]);

  return (
    <ConfirmContext.Provider value={value}>
      {children}
      <Dialog
        open={Boolean(pending?.open)}
        onOpenChange={(open) => {
          if (!open) close(false);
        }}
      >
        <DialogContent
          showCloseButton={false}
          className="sm:max-w-md"
          onOpenAutoFocus={(e) => {
            e.preventDefault();
          }}
        >
          <DialogHeader className="sm:flex-row sm:items-start sm:gap-4 sm:text-left">
            <div
              className={cn(
                "mx-auto flex size-12 shrink-0 items-center justify-center rounded-full sm:mx-0",
                ui.iconClass,
              )}
              aria-hidden
            >
              <Icon className="size-6" />
            </div>
            <div className="min-w-0 space-y-2">
              <DialogTitle>{pending?.title}</DialogTitle>
              {pending?.description ? (
                <DialogDescription>{pending.description}</DialogDescription>
              ) : null}
            </div>
          </DialogHeader>
          <DialogFooter className="gap-2 sm:justify-end">
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                close(false);
              }}
            >
              {pending?.cancelLabel ?? fr.common.cancel}
            </Button>
            <Button
              type="button"
              variant={ui.confirmVariant}
              onClick={() => {
                close(true);
              }}
            >
              {pending?.confirmLabel ?? fr.common.confirm}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </ConfirmContext.Provider>
  );
}
