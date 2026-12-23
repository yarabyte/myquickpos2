"use client";

import { Home, Sparkles, Ticket, UserRound } from "lucide-react";
import { fr } from "@/i18n/fr";
import { cn } from "@/lib/utils";

export type ClientTab = "home" | "loyalty" | "vouchers" | "account";

const TABS: Array<{
  id: ClientTab;
  label: string;
  icon: typeof Home;
}> = [
  { id: "home", label: fr.client.navHome, icon: Home },
  { id: "loyalty", label: fr.client.navLoyalty, icon: Sparkles },
  { id: "vouchers", label: fr.client.navVouchers, icon: Ticket },
  { id: "account", label: fr.client.navAccount, icon: UserRound },
];

type Props = {
  active: ClientTab;
  onChange: (tab: ClientTab) => void;
  vouchersBadge?: number;
};

export function ClientFooterNav({ active, onChange, vouchersBadge }: Props) {
  return (
    <nav
      className="bg-background/95 fixed inset-x-0 bottom-0 z-40 border-t border-border/60 shadow-sm backdrop-blur-md"
      style={{ paddingBottom: "max(0.5rem, env(safe-area-inset-bottom))" }}
      aria-label={fr.client.title}
    >
      <div className="mx-auto grid max-w-md grid-cols-4 gap-1 px-2 pt-1.5">
        {TABS.map((tab) => {
          const Icon = tab.icon;
          const selected = active === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={selected}
              className={cn(
                "relative flex min-h-12 flex-col items-center justify-center gap-0.5 rounded-xl text-[11px] font-medium transition-colors",
                selected
                  ? "text-foreground"
                  : "text-muted-foreground hover:text-foreground",
              )}
              onClick={() => {
                onChange(tab.id);
              }}
            >
              <span
                className={cn(
                  "relative flex size-8 items-center justify-center rounded-full",
                  selected && "bg-accent text-accent-foreground",
                )}
              >
                <Icon
                  className={cn("size-5", selected && "stroke-[2.25]")}
                  aria-hidden
                />
                {tab.id === "vouchers" &&
                vouchersBadge !== undefined &&
                vouchersBadge > 0 ? (
                  <span className="bg-primary text-primary-foreground absolute -top-1.5 -right-2.5 flex h-4 min-w-4 items-center justify-center rounded-full px-1 text-[10px] tabular-nums">
                    {vouchersBadge > 9 ? "9+" : vouchersBadge}
                  </span>
                ) : null}
              </span>
              {tab.label}
            </button>
          );
        })}
      </div>
    </nav>
  );
}
