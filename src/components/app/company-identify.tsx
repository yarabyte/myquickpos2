"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import {
  attachCompanyToOrderAction,
  checkCompanyCreditAction,
  listCompaniesAction,
} from "@/app/actions/companies";
import { fr } from "@/i18n/fr";

type Hit = {
  id: string;
  legalName: string;
};

type Props = {
  orderId?: string;
  expectedVersion?: number;
  amountDue?: number;
  onAttached?: (company: Hit) => void;
  onCreditWarning?: (exceeded: boolean) => void;
};

export function CompanyIdentify({
  orderId,
  expectedVersion,
  amountDue = 0,
  onAttached,
  onCreditWarning,
}: Props) {
  const [query, setQuery] = useState("");
  const [hits, setHits] = useState<Hit[]>([]);
  const [pending, startTransition] = useTransition();

  return (
    <div className="border-border space-y-3 rounded-lg border p-3">
      <p className="text-sm font-medium">{fr.companies.identify}</p>
      <input
        className="border-input w-full rounded-md border px-2 py-1.5 text-sm"
        placeholder={fr.companies.search}
        value={query}
        onChange={(e) => {
          const value = e.target.value;
          setQuery(value);
          if (value.trim().length < 2) {
            setHits([]);
            return;
          }
          startTransition(async () => {
            try {
              const res = await listCompaniesAction({ query: value });
              setHits(
                res.items.map((c) => ({ id: c.id, legalName: c.legalName })),
              );
            } catch {
              setHits([]);
            }
          });
        }}
      />
      <ul className="space-y-1">
        {hits.map((h) => (
          <li key={h.id}>
            <button
              type="button"
              className="hover:bg-muted w-full rounded-md px-2 py-1.5 text-left text-sm"
              disabled={pending}
              onClick={() => {
                if (orderId && expectedVersion !== undefined) {
                  startTransition(async () => {
                    try {
                      await attachCompanyToOrderAction({
                        orderId,
                        companyId: h.id,
                        expectedVersion,
                      });
                      if (amountDue > 0) {
                        const check = await checkCompanyCreditAction({
                          companyId: h.id,
                          additionalAmount: amountDue,
                        });
                        onCreditWarning?.(check.creditLimitExceeded);
                        if (check.creditLimitExceeded) {
                          toast.warning(fr.caisse.creditLimitWarning);
                        }
                      }
                      onAttached?.(h);
                    } catch {
                      toast.error(fr.common.error);
                    }
                  });
                } else {
                  onAttached?.(h);
                }
              }}
            >
              {h.legalName}
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
