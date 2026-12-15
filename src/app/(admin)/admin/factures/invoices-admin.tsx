"use client";

import Link from "next/link";
import {
  Banknote,
  ChevronDown,
  Download,
  Eye,
  FileText,
  Plus,
  Search,
} from "lucide-react";
import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  useTransition,
} from "react";
import { toast } from "sonner";
import { v7 as uuidv7 } from "uuid";
import { listCompaniesAction } from "@/app/actions/companies";
import {
  collectInvoicePaymentAction,
  downloadInvoicePdfAction,
  issueDepositInvoiceAction,
  issueFinalInvoiceAction,
  issueGroupedInvoiceAction,
  listInvoicesAction,
} from "@/app/actions/invoices";
import { ListPagination } from "@/components/app/list-pagination";
import { MoneyDisplay } from "@/components/app/money-display";
import { PdfPreviewDialog } from "@/components/app/pdf-preview-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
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
import { formatMoney } from "@/lib/money";
import { downloadPdfBase64 } from "@/lib/pdf-client";
import { cn } from "@/lib/utils";
import { liveDepositPreview } from "@/server/domain/invoice";
import {
  ADMIN_PAGE_SIZE,
  clampPage,
  pageOffset,
} from "@/server/domain/pagination";

type InvoiceRow = Awaited<
  ReturnType<typeof listInvoicesAction>
>["items"][number];
type InvoiceStatus = InvoiceRow["status"];
type PaymentMethod = "CASH" | "ORANGE_MONEY" | "MTN_MOMO" | "CARD";
type StatusFilter = "all" | "open" | "OVERDUE" | "PAID";
type IssueMode = "deposit" | "final" | "grouped";

type PdfPreviewState = {
  title: string;
  base64: string | null;
  filename: string | null;
  loading: boolean;
  error: boolean;
};

const dateFmt = new Intl.DateTimeFormat("fr-FR", {
  timeZone: "Africa/Douala",
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
});

function dateLabel(v: Date | string) {
  const d = typeof v === "string" ? new Date(v) : v;
  if (Number.isNaN(d.getTime())) return "—";
  return dateFmt.format(d);
}

function statusBadgeClass(status: InvoiceStatus): string {
  switch (status) {
    case "PAID":
      return "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400";
    case "OVERDUE":
      return "border-destructive/30 bg-destructive/10 text-destructive";
    case "PARTIALLY_PAID":
      return "border-amber-500/30 bg-amber-500/10 text-amber-800 dark:text-amber-400";
    case "CANCELLED":
      return "border-border bg-muted text-muted-foreground";
    default:
      return "";
  }
}

function canCollect(inv: InvoiceRow): boolean {
  return (
    inv.balance > 0 && inv.status !== "CANCELLED" && inv.type !== "CREDIT_NOTE"
  );
}

export function InvoicesAdmin() {
  const [rows, setRows] = useState<InvoiceRow[]>([]);
  const [total, setTotal] = useState(0);
  const [outstanding, setOutstanding] = useState(0);
  const [page, setPage] = useState(1);
  const [loaded, setLoaded] = useState(false);
  const [pending, startTransition] = useTransition();
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [companies, setCompanies] = useState<
    Array<{ id: string; legalName: string }>
  >([]);
  const [collectOpen, setCollectOpen] = useState(false);
  const [selected, setSelected] = useState<InvoiceRow | null>(null);
  const [payment, setPayment] = useState({
    amount: "",
    method: "CASH" as PaymentMethod,
    reference: "",
  });
  const [issueOpen, setIssueOpen] = useState<IssueMode | null>(null);
  const [issueCompanyId, setIssueCompanyId] = useState("");
  const [issueTotalTtc, setIssueTotalTtc] = useState("");
  const [issuePct, setIssuePct] = useState("30");
  const [depositIds, setDepositIds] = useState("");
  const [groupFrom, setGroupFrom] = useState("");
  const [groupTo, setGroupTo] = useState("");
  const [pdfPreview, setPdfPreview] = useState<PdfPreviewState | null>(null);

  const currentPage = clampPage(page, total);

  function openInvoicePdfPreview(invoiceId: string) {
    setPdfPreview({
      title: fr.companies.previewInvoice,
      base64: null,
      filename: null,
      loading: true,
      error: false,
    });
    startTransition(async () => {
      try {
        const pdf = await downloadInvoicePdfAction({ invoiceId });
        setPdfPreview({
          title: fr.companies.previewInvoice,
          base64: pdf.base64,
          filename: pdf.filename,
          loading: false,
          error: false,
        });
      } catch {
        setPdfPreview({
          title: fr.companies.previewInvoice,
          base64: null,
          filename: null,
          loading: false,
          error: true,
        });
        toast.error(fr.common.error);
      }
    });
  }

  const liveDepositAmount = useMemo(
    () =>
      issueOpen === "deposit"
        ? liveDepositPreview(issueTotalTtc, issuePct)
        : null,
    [issueOpen, issueTotalTtc, issuePct],
  );

  const liveFinalAmount = useMemo(() => {
    if (issueOpen !== "final") return null;
    const total = Number.parseInt(issueTotalTtc, 10);
    return Number.isFinite(total) && total >= 0 ? total : null;
  }, [issueOpen, issueTotalTtc]);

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

  const reload = useCallback(() => {
    startTransition(async () => {
      try {
        const list = await listInvoicesAction({
          take: ADMIN_PAGE_SIZE,
          skip: pageOffset(currentPage, total),
          ...(debouncedSearch ? { search: debouncedSearch } : {}),
          ...(statusFilter === "open" ? { openOnly: true } : {}),
          ...(statusFilter === "OVERDUE" || statusFilter === "PAID"
            ? { status: statusFilter }
            : {}),
        });
        setRows(list.items);
        setTotal(list.total);
        setOutstanding(list.outstanding);
        const nextPage = clampPage(currentPage, list.total);
        if (nextPage !== currentPage) setPage(nextPage);
      } catch {
        toast.error(fr.common.error);
      } finally {
        setLoaded(true);
      }
    });
  }, [statusFilter, debouncedSearch, currentPage, total]);

  useEffect(() => {
    reload();
  }, [reload]);

  useEffect(() => {
    startTransition(async () => {
      try {
        const list = await listCompaniesAction({});
        setCompanies(
          list.items.map((c) => ({ id: c.id, legalName: c.legalName })),
        );
        if (list.items[0]) setIssueCompanyId(list.items[0].id);
      } catch {
        /* ignore */
      }
    });
  }, []);

  const filters: Array<{ id: StatusFilter; label: string }> = [
    { id: "all", label: fr.invoices.filterAll },
    { id: "open", label: fr.invoices.filterOpen },
    { id: "OVERDUE", label: fr.invoices.filterOverdue },
    { id: "PAID", label: fr.invoices.filterPaid },
  ];

  function openCollect(inv: InvoiceRow) {
    setSelected(inv);
    setPayment({
      amount: String(inv.balance),
      method: "CASH",
      reference: "",
    });
    setCollectOpen(true);
  }

  function openIssue(mode: IssueMode) {
    setIssueOpen(mode);
    setIssueTotalTtc("");
    setIssuePct("30");
    setDepositIds("");
    setGroupFrom("");
    setGroupTo("");
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
        <div className="relative min-w-0 flex-1">
          <Search
            className="text-muted-foreground pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2"
            aria-hidden
          />
          <Input
            className="pl-9"
            placeholder={fr.invoices.search}
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
            }}
            aria-label={fr.common.search}
          />
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div
            className="bg-muted flex flex-wrap gap-1 rounded-lg p-1"
            role="tablist"
            aria-label={fr.invoices.status}
          >
            {filters.map((f) => (
              <button
                key={f.id}
                type="button"
                role="tab"
                aria-selected={statusFilter === f.id}
                className={cn(
                  "rounded-md px-3 py-1.5 text-sm transition-colors",
                  statusFilter === f.id
                    ? "bg-background text-foreground shadow-sm"
                    : "text-muted-foreground hover:text-foreground",
                )}
                onClick={() => {
                  setStatusFilter(f.id);
                  setPage(1);
                }}
              >
                {f.label}
              </button>
            ))}
          </div>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button type="button">
                <Plus className="size-4" aria-hidden />
                {fr.invoices.issueNew}
                <ChevronDown className="size-4 opacity-70" aria-hidden />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem onClick={() => openIssue("deposit")}>
                {fr.invoices.issueDeposit}
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => openIssue("final")}>
                {fr.invoices.issueFinal}
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => openIssue("grouped")}>
                {fr.invoices.issueGrouped}
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-muted-foreground text-sm tabular-nums">
          {fr.invoices.invoiceCount.replace("{n}", String(total))}
        </p>
        {outstanding > 0 ? (
          <p className="text-sm">
            <span className="text-muted-foreground">
              {fr.invoices.outstanding}{" "}
            </span>
            <span className="font-medium tabular-nums">
              {formatMoney(outstanding)}
            </span>
          </p>
        ) : null}
      </div>

      {!loaded ? (
        <div className="space-y-2">
          <Skeleton className="h-12 w-full rounded-lg" />
          <Skeleton className="h-12 w-full rounded-lg" />
          <Skeleton className="h-12 w-full rounded-lg" />
        </div>
      ) : rows.length === 0 ? (
        <div className="border-border flex flex-col items-center justify-center gap-2 rounded-xl border border-dashed px-4 py-14 text-center">
          <FileText
            className="text-muted-foreground size-8 opacity-60"
            aria-hidden
          />
          <p className="text-sm font-medium">{fr.invoices.noInvoices}</p>
          <p className="text-muted-foreground max-w-sm text-sm">
            {fr.invoices.noInvoicesHint}
          </p>
          <Button
            type="button"
            className="mt-2"
            onClick={() => {
              openIssue("deposit");
            }}
          >
            <Plus className="size-4" aria-hidden />
            {fr.invoices.issueDeposit}
          </Button>
        </div>
      ) : (
        <div className="border-border overflow-hidden rounded-xl border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{fr.invoices.number}</TableHead>
                <TableHead>{fr.invoices.company}</TableHead>
                <TableHead className="hidden sm:table-cell">
                  {fr.invoices.type}
                </TableHead>
                <TableHead className="hidden md:table-cell">
                  {fr.invoices.status}
                </TableHead>
                <TableHead className="hidden lg:table-cell">
                  {fr.invoices.dueDate}
                </TableHead>
                <TableHead className="text-right">
                  {fr.invoices.balance}
                </TableHead>
                <TableHead className="w-[1%] whitespace-nowrap">
                  <span className="sr-only">{fr.invoices.collect}</span>
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((inv) => {
                const statusLabel =
                  fr.invoices.statusLabels[
                    inv.status as keyof typeof fr.invoices.statusLabels
                  ] ?? inv.status;
                const typeLabel =
                  fr.invoices.typeLabels[
                    inv.type as keyof typeof fr.invoices.typeLabels
                  ] ?? inv.type;
                return (
                  <TableRow key={inv.id} className="group">
                    <TableCell className="font-medium tabular-nums">
                      {inv.number}
                      <p className="text-muted-foreground mt-0.5 text-xs sm:hidden">
                        {typeLabel} · {statusLabel}
                      </p>
                    </TableCell>
                    <TableCell>
                      <Link
                        href={`/admin/entreprises/${inv.company.id}`}
                        className="hover:underline"
                        title={fr.invoices.openCompany}
                      >
                        {inv.company.legalName}
                      </Link>
                      <p className="text-muted-foreground mt-0.5 text-xs lg:hidden">
                        {fr.invoices.dueDate} {dateLabel(inv.dueDate)}
                      </p>
                    </TableCell>
                    <TableCell className="hidden sm:table-cell">
                      <Badge variant="outline">{typeLabel}</Badge>
                    </TableCell>
                    <TableCell className="hidden md:table-cell">
                      <Badge
                        variant="outline"
                        className={statusBadgeClass(inv.status)}
                      >
                        {statusLabel}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-muted-foreground hidden tabular-nums lg:table-cell">
                      {dateLabel(inv.dueDate)}
                    </TableCell>
                    <TableCell className="text-right">
                      <div className="flex flex-col items-end gap-0.5">
                        <MoneyDisplay amount={inv.balance} size="sm" />
                        {inv.balance !== inv.totalTtc ? (
                          <span className="text-muted-foreground text-xs tabular-nums">
                            / {formatMoney(inv.totalTtc)}
                          </span>
                        ) : null}
                      </div>
                    </TableCell>
                    <TableCell className="w-[1%] whitespace-nowrap">
                      <div className="flex items-center justify-end gap-1.5">
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          className="shrink-0"
                          disabled={pending}
                          aria-label={fr.companies.previewInvoice}
                          onClick={() => {
                            openInvoicePdfPreview(inv.id);
                          }}
                        >
                          <Eye className="size-3.5" aria-hidden />
                          {fr.companies.preview}
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          className="shrink-0"
                          disabled={pending}
                          aria-label={fr.invoices.downloadPdf}
                          onClick={() => {
                            startTransition(async () => {
                              try {
                                const pdf = await downloadInvoicePdfAction({
                                  invoiceId: inv.id,
                                });
                                downloadPdfBase64(pdf.base64, pdf.filename);
                              } catch {
                                toast.error(fr.common.error);
                              }
                            });
                          }}
                        >
                          <Download className="size-3.5" aria-hidden />
                          PDF
                        </Button>
                        {canCollect(inv) ? (
                          <Button
                            type="button"
                            size="sm"
                            className="shrink-0"
                            disabled={pending}
                            onClick={() => {
                              openCollect(inv);
                            }}
                          >
                            <Banknote className="size-3.5" aria-hidden />
                            {fr.invoices.collect}
                          </Button>
                        ) : null}
                      </div>
                    </TableCell>
                  </TableRow>
                );
              })}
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

      <Dialog open={collectOpen} onOpenChange={setCollectOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{fr.invoices.collect}</DialogTitle>
            <DialogDescription>
              {selected
                ? `${selected.number} — ${selected.company.legalName}`
                : fr.invoices.collectHint}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div className="space-y-1.5">
              <Label htmlFor="collect-amount">{fr.invoices.amount}</Label>
              <Input
                id="collect-amount"
                inputMode="numeric"
                value={payment.amount}
                onChange={(e) => {
                  setPayment((s) => ({ ...s, amount: e.target.value }));
                }}
              />
            </div>
            <div className="space-y-1.5">
              <Label>{fr.invoices.method}</Label>
              <Select
                value={payment.method}
                onValueChange={(value) => {
                  setPayment((s) => ({
                    ...s,
                    method: value as PaymentMethod,
                  }));
                }}
              >
                <SelectTrigger className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="CASH">{fr.caisse.cash}</SelectItem>
                  <SelectItem value="ORANGE_MONEY">
                    {fr.caisse.orangeMoney}
                  </SelectItem>
                  <SelectItem value="MTN_MOMO">{fr.caisse.mtnMomo}</SelectItem>
                  <SelectItem value="CARD">{fr.caisse.card}</SelectItem>
                </SelectContent>
              </Select>
            </div>
            {payment.method !== "CASH" ? (
              <div className="space-y-1.5">
                <Label htmlFor="collect-ref">{fr.caisse.reference}</Label>
                <Input
                  id="collect-ref"
                  value={payment.reference}
                  onChange={(e) => {
                    setPayment((s) => ({ ...s, reference: e.target.value }));
                  }}
                />
              </div>
            ) : null}
          </div>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                setCollectOpen(false);
              }}
            >
              {fr.common.cancel}
            </Button>
            <Button
              type="button"
              disabled={pending}
              onClick={() => {
                if (!selected) return;
                startTransition(async () => {
                  try {
                    await collectInvoicePaymentAction({
                      invoiceId: selected.id,
                      amount: Number.parseInt(payment.amount, 10) || 0,
                      method: payment.method,
                      idempotencyKey: uuidv7(),
                      ...(payment.reference
                        ? { reference: payment.reference }
                        : {}),
                    });
                    toast.success(fr.invoices.collectSuccess);
                    setCollectOpen(false);
                    reload();
                  } catch {
                    toast.error(fr.common.error);
                  }
                });
              }}
            >
              {fr.common.confirm}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog
        open={issueOpen !== null}
        onOpenChange={(open) => {
          if (!open) setIssueOpen(null);
        }}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>
              {issueOpen === "deposit" && fr.invoices.issueDeposit}
              {issueOpen === "final" && fr.invoices.issueFinal}
              {issueOpen === "grouped" && fr.invoices.issueGrouped}
            </DialogTitle>
            <DialogDescription>{fr.invoices.subtitle}</DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div className="space-y-1.5">
              <Label>{fr.invoices.company}</Label>
              <Select value={issueCompanyId} onValueChange={setIssueCompanyId}>
                <SelectTrigger className="w-full">
                  <SelectValue placeholder={fr.invoices.company} />
                </SelectTrigger>
                <SelectContent>
                  {companies.map((c) => (
                    <SelectItem key={c.id} value={c.id}>
                      {c.legalName}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            {(issueOpen === "deposit" || issueOpen === "final") && (
              <div className="space-y-1.5">
                <Label htmlFor="issue-ttc">{fr.invoices.issueTotalTtc}</Label>
                <Input
                  id="issue-ttc"
                  inputMode="numeric"
                  value={issueTotalTtc}
                  onChange={(e) => {
                    setIssueTotalTtc(e.target.value);
                  }}
                />
              </div>
            )}
            {issueOpen === "deposit" ? (
              <div className="space-y-1.5">
                <Label htmlFor="issue-pct">{fr.invoices.issueDepositPct}</Label>
                <Input
                  id="issue-pct"
                  inputMode="numeric"
                  value={issuePct}
                  onChange={(e) => {
                    setIssuePct(e.target.value);
                  }}
                />
              </div>
            ) : null}
            {issueOpen === "final" ? (
              <div className="space-y-1.5">
                <Label htmlFor="issue-deposits">
                  {fr.invoices.issueDepositIds}
                </Label>
                <Input
                  id="issue-deposits"
                  value={depositIds}
                  onChange={(e) => {
                    setDepositIds(e.target.value);
                  }}
                  placeholder={fr.invoices.issueDepositIdsHint}
                />
              </div>
            ) : null}
            {issueOpen === "grouped" ? (
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="group-from">{fr.invoices.periodFrom}</Label>
                  <Input
                    id="group-from"
                    type="date"
                    value={groupFrom}
                    onChange={(e) => {
                      setGroupFrom(e.target.value);
                    }}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="group-to">{fr.invoices.periodTo}</Label>
                  <Input
                    id="group-to"
                    type="date"
                    value={groupTo}
                    onChange={(e) => {
                      setGroupTo(e.target.value);
                    }}
                  />
                </div>
              </div>
            ) : null}
            {liveDepositAmount !== null ? (
              <div className="border-border flex items-baseline justify-between gap-3 border-t pt-3">
                <span className="text-sm font-medium">
                  {fr.invoices.issueDepositLive}
                </span>
                <span aria-live="polite">
                  <MoneyDisplay amount={liveDepositAmount} size="lg" />
                </span>
              </div>
            ) : null}
            {liveFinalAmount !== null ? (
              <div className="border-border flex items-baseline justify-between gap-3 border-t pt-3">
                <span className="text-sm font-medium">
                  {fr.invoices.issueFinalLive}
                </span>
                <span aria-live="polite">
                  <MoneyDisplay amount={liveFinalAmount} size="lg" />
                </span>
              </div>
            ) : null}
          </div>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                setIssueOpen(null);
              }}
            >
              {fr.common.cancel}
            </Button>
            <Button
              type="button"
              disabled={pending || !issueCompanyId}
              onClick={() => {
                startTransition(async () => {
                  try {
                    if (issueOpen === "deposit") {
                      await issueDepositInvoiceAction({
                        companyId: issueCompanyId,
                        totalTtc: Number.parseInt(issueTotalTtc, 10) || 0,
                        pct: Number.parseFloat(issuePct) || 30,
                      });
                    } else if (issueOpen === "final") {
                      await issueFinalInvoiceAction({
                        companyId: issueCompanyId,
                        totalTtc: Number.parseInt(issueTotalTtc, 10) || 0,
                        depositInvoiceIds: depositIds
                          .split(",")
                          .map((s) => s.trim())
                          .filter(Boolean),
                      });
                    } else if (issueOpen === "grouped") {
                      await issueGroupedInvoiceAction({
                        companyId: issueCompanyId,
                        from: new Date(`${groupFrom}T00:00:00.000Z`),
                        to: new Date(`${groupTo}T23:59:59.999Z`),
                      });
                    }
                    toast.success(fr.invoices.issueSuccess);
                    setIssueOpen(null);
                    reload();
                  } catch {
                    toast.error(fr.common.error);
                  }
                });
              }}
            >
              {fr.common.confirm}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <PdfPreviewDialog
        open={pdfPreview !== null}
        onOpenChange={(open) => {
          if (!open) setPdfPreview(null);
        }}
        title={pdfPreview?.title ?? fr.companies.preview}
        base64={pdfPreview?.base64 ?? null}
        filename={pdfPreview?.filename ?? null}
        loading={pdfPreview?.loading ?? false}
        error={pdfPreview?.error ?? false}
      />
    </div>
  );
}
