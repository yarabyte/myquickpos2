"use client";

import Link from "next/link";
import { Building2, ChevronRight, Plus, Search } from "lucide-react";
import { useCallback, useEffect, useState, useTransition } from "react";
import { toast } from "sonner";
import {
  createCompanyAction,
  listCompaniesAction,
} from "@/app/actions/companies";
import { ListPagination } from "@/components/app/list-pagination";
import { MoneyDisplay } from "@/components/app/money-display";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { fr } from "@/i18n/fr";
import {
  ADMIN_PAGE_SIZE,
  clampPage,
  pageOffset,
} from "@/server/domain/pagination";

type Row = {
  id: string;
  legalName: string;
  niu: string | null;
  paymentTermsDays: number;
  creditLimit: number | null;
  primaryContact: { name: string; phone: string } | null;
};

export function CompaniesAdmin() {
  const [rows, setRows] = useState<Row[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [showCreate, setShowCreate] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [pending, startTransition] = useTransition();
  const [form, setForm] = useState({
    legalName: "",
    niu: "",
    address: "",
    paymentTermsDays: "30",
    creditLimit: "",
  });

  useEffect(() => {
    const id = window.setTimeout(() => {
      const next = search.trim();
      setDebouncedSearch((prev) => {
        if (prev !== next) setPage(1);
        return next;
      });
    }, 300);
    return () => {
      window.clearTimeout(id);
    };
  }, [search]);

  const currentPage = clampPage(page, total);

  const reload = useCallback(() => {
    startTransition(async () => {
      try {
        const res = await listCompaniesAction({
          query: debouncedSearch.length >= 2 ? debouncedSearch : undefined,
          take: ADMIN_PAGE_SIZE,
          skip: pageOffset(currentPage, total),
        });
        setRows(
          res.items.map((c) => ({
            id: c.id,
            legalName: c.legalName,
            niu: c.niu,
            paymentTermsDays: c.paymentTermsDays,
            creditLimit: c.creditLimit,
            primaryContact: c.primaryContact,
          })),
        );
        setTotal(res.total);
        const nextPage = clampPage(currentPage, res.total);
        if (nextPage !== currentPage) setPage(nextPage);
      } catch {
        toast.error(fr.common.error);
      } finally {
        setLoaded(true);
      }
    });
  }, [debouncedSearch, currentPage, total]);

  useEffect(() => {
    reload();
  }, [reload]);

  function createCompany() {
    startTransition(async () => {
      try {
        await createCompanyAction({
          legalName: form.legalName.trim(),
          ...(form.niu.trim() ? { niu: form.niu.trim() } : {}),
          ...(form.address.trim() ? { address: form.address.trim() } : {}),
          paymentTermsDays: Number.parseInt(form.paymentTermsDays, 10) || 30,
          creditLimit: form.creditLimit
            ? Number.parseInt(form.creditLimit, 10)
            : null,
        });
        toast.success(fr.common.save);
        setForm({
          legalName: "",
          niu: "",
          address: "",
          paymentTermsDays: "30",
          creditLimit: "",
        });
        setShowCreate(false);
        reload();
      } catch {
        toast.error(fr.common.error);
      }
    });
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <div className="relative min-w-0 flex-1">
          <Search
            className="text-muted-foreground pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2"
            aria-hidden
          />
          <Input
            className="pl-9"
            placeholder={fr.companies.search}
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
            }}
            aria-label={fr.common.search}
          />
        </div>
        <Button
          type="button"
          variant={showCreate ? "outline" : "default"}
          onClick={() => {
            setShowCreate((v) => !v);
          }}
        >
          <Plus className="size-4" aria-hidden />
          {showCreate ? fr.companies.hideCreate : fr.companies.showCreate}
        </Button>
      </div>

      {showCreate ? (
        <form
          className="border-border bg-muted/20 grid gap-3 rounded-xl border p-4 md:grid-cols-2"
          onSubmit={(e) => {
            e.preventDefault();
            createCompany();
          }}
        >
          <p className="text-muted-foreground text-sm font-medium md:col-span-2">
            {fr.companies.create}
          </p>
          <div className="space-y-1.5">
            <Label htmlFor="legalName">{fr.companies.legalName}</Label>
            <Input
              id="legalName"
              required
              value={form.legalName}
              onChange={(e) => {
                setForm((s) => ({ ...s, legalName: e.target.value }));
              }}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="niu">{fr.companies.niu}</Label>
            <Input
              id="niu"
              value={form.niu}
              onChange={(e) => {
                setForm((s) => ({ ...s, niu: e.target.value }));
              }}
            />
          </div>
          <div className="space-y-1.5 md:col-span-2">
            <Label htmlFor="address">{fr.companies.address}</Label>
            <Input
              id="address"
              value={form.address}
              onChange={(e) => {
                setForm((s) => ({ ...s, address: e.target.value }));
              }}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="terms">{fr.companies.paymentTermsDays}</Label>
            <Input
              id="terms"
              inputMode="numeric"
              value={form.paymentTermsDays}
              onChange={(e) => {
                setForm((s) => ({
                  ...s,
                  paymentTermsDays: e.target.value,
                }));
              }}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="credit">{fr.companies.creditLimit}</Label>
            <Input
              id="credit"
              inputMode="numeric"
              value={form.creditLimit}
              onChange={(e) => {
                setForm((s) => ({ ...s, creditLimit: e.target.value }));
              }}
            />
          </div>
          <div className="flex justify-end gap-2 md:col-span-2">
            <Button
              type="button"
              variant="ghost"
              onClick={() => {
                setShowCreate(false);
              }}
            >
              {fr.common.cancel}
            </Button>
            <Button type="submit" disabled={pending}>
              {fr.common.add}
            </Button>
          </div>
        </form>
      ) : null}

      <div className="flex items-center justify-between gap-2">
        <p className="text-muted-foreground text-sm tabular-nums">
          {fr.companies.companyCount.replace("{n}", String(total))}
        </p>
      </div>

      {!loaded ? (
        <div className="space-y-2">
          <Skeleton className="h-12 w-full rounded-lg" />
          <Skeleton className="h-12 w-full rounded-lg" />
          <Skeleton className="h-12 w-full rounded-lg" />
        </div>
      ) : rows.length === 0 ? (
        <div className="border-border flex flex-col items-center justify-center gap-2 rounded-xl border border-dashed px-4 py-14 text-center">
          <Building2
            className="text-muted-foreground size-8 opacity-60"
            aria-hidden
          />
          <p className="text-sm font-medium">{fr.companies.noCompanies}</p>
          <p className="text-muted-foreground max-w-sm text-sm">
            {fr.companies.noCompaniesHint}
          </p>
          <Button
            type="button"
            className="mt-2"
            onClick={() => {
              setShowCreate(true);
            }}
          >
            <Plus className="size-4" aria-hidden />
            {fr.companies.showCreate}
          </Button>
        </div>
      ) : (
        <div className="border-border overflow-hidden rounded-xl border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{fr.companies.legalName}</TableHead>
                <TableHead className="hidden sm:table-cell">
                  {fr.companies.niu}
                </TableHead>
                <TableHead className="hidden md:table-cell">
                  {fr.companies.contacts}
                </TableHead>
                <TableHead className="hidden lg:table-cell">
                  {fr.companies.paymentTermsDays}
                </TableHead>
                <TableHead className="text-right">
                  {fr.companies.creditLimit}
                </TableHead>
                <TableHead className="w-10">
                  <span className="sr-only">{fr.companies.openDetail}</span>
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((r) => (
                <TableRow key={r.id} className="group">
                  <TableCell>
                    <Link
                      href={`/admin/entreprises/${r.id}`}
                      className="font-medium hover:underline"
                    >
                      {r.legalName}
                    </Link>
                    <p className="text-muted-foreground mt-0.5 text-xs sm:hidden">
                      {r.niu ?? "—"}
                    </p>
                  </TableCell>
                  <TableCell className="text-muted-foreground hidden tabular-nums sm:table-cell">
                    {r.niu ?? "—"}
                  </TableCell>
                  <TableCell className="hidden md:table-cell">
                    {r.primaryContact ? (
                      <div className="min-w-0">
                        <p className="truncate text-sm">
                          {r.primaryContact.name}
                        </p>
                        <p className="text-muted-foreground truncate text-xs tabular-nums">
                          {r.primaryContact.phone}
                        </p>
                      </div>
                    ) : (
                      <span className="text-muted-foreground">—</span>
                    )}
                  </TableCell>
                  <TableCell className="text-muted-foreground hidden tabular-nums lg:table-cell">
                    {fr.companies.paymentTermsShort.replace(
                      "{n}",
                      String(r.paymentTermsDays),
                    )}
                  </TableCell>
                  <TableCell className="text-right tabular-nums">
                    {r.creditLimit != null ? (
                      <MoneyDisplay amount={r.creditLimit} size="sm" />
                    ) : (
                      <span className="text-muted-foreground">—</span>
                    )}
                  </TableCell>
                  <TableCell>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      className="size-8 opacity-60 group-hover:opacity-100"
                      asChild
                    >
                      <Link
                        href={`/admin/entreprises/${r.id}`}
                        aria-label={fr.companies.openDetail}
                      >
                        <ChevronRight className="size-4" />
                      </Link>
                    </Button>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}

      <ListPagination
        page={currentPage}
        total={total}
        disabled={pending}
        onPageChange={setPage}
      />
    </div>
  );
}
