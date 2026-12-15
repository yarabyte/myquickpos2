"use client";

import Link from "next/link";
import {
  ArrowLeft,
  Building2,
  Download,
  FilePlus2,
  Pencil,
  Plus,
  Send,
  Trash2,
  UserRound,
} from "lucide-react";
import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  useTransition,
} from "react";
import { toast } from "sonner";
import { listProductsAction } from "@/app/actions/catalog";
import { addContactAction, getCompanyAction } from "@/app/actions/companies";
import {
  convertQuoteToInvoiceAction,
  downloadInvoicePdfAction,
} from "@/app/actions/invoices";
import {
  createQuoteAction,
  downloadQuotePdfAction,
  sendQuoteAction,
  updateQuoteDraftAction,
} from "@/app/actions/quotes";
import { useConfirm } from "@/components/app/confirm-dialog";
import { MoneyDisplay } from "@/components/app/money-display";
import { Badge } from "@/components/ui/badge";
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
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { fr } from "@/i18n/fr";
import { formatMoney } from "@/lib/money";
import { cn } from "@/lib/utils";
import {
  applyCatalogProductToLine,
  emptyQuoteLineDraft,
  filterCatalogProducts,
  quoteLineDraftsToPayload,
  quoteLinesFromServer,
  setQuoteLineLabel,
  type CatalogProductHit,
  type QuoteLineDraft,
} from "@/server/domain/quote-lines";

function downloadPdfBase64(base64: string, filename: string) {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  const blob = new Blob([bytes], { type: "application/pdf" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

function dateLabel(v: Date | string) {
  if (typeof v === "string") return v.slice(0, 10);
  return v.toISOString().slice(0, 10);
}

function quoteStatusLabel(status: string): string {
  const map = fr.companies.quoteStatus;
  return map[status as keyof typeof map] ?? status;
}

type CompanyView = Awaited<ReturnType<typeof getCompanyAction>>;

export function CompanyDetailAdmin({ companyId }: { companyId: string }) {
  const confirm = useConfirm();
  const [company, setCompany] = useState<CompanyView | null>(null);
  const [pending, startTransition] = useTransition();
  const [tab, setTab] = useState("contacts");
  const [showQuoteForm, setShowQuoteForm] = useState(false);
  const [editingQuoteId, setEditingQuoteId] = useState<string | null>(null);
  const [contact, setContact] = useState({
    name: "",
    phone: "",
    email: "",
  });
  const [validUntil, setValidUntil] = useState("");
  const [quoteNotes, setQuoteNotes] = useState("");
  const [lines, setLines] = useState<QuoteLineDraft[]>([emptyQuoteLineDraft()]);
  const [catalog, setCatalog] = useState<CatalogProductHit[]>([]);
  const [activeLineIdx, setActiveLineIdx] = useState<number | null>(null);

  const reload = useCallback(() => {
    startTransition(async () => {
      try {
        const data = await getCompanyAction({ id: companyId });
        setCompany(data);
      } catch {
        toast.error(fr.common.error);
      }
    });
  }, [companyId]);

  useEffect(() => {
    reload();
  }, [reload]);

  useEffect(() => {
    startTransition(async () => {
      try {
        const products = await listProductsAction({});
        setCatalog(
          products
            .filter((p) => p.isAvailable)
            .map((p) => ({
              id: p.id,
              name: p.name,
              priceTtc: p.priceTtc,
              vatRateBp: p.vatRateBp,
              isAvailable: p.isAvailable,
            })),
        );
      } catch {
        setCatalog([]);
      }
    });
  }, []);

  const creditLeft = useMemo(() => {
    if (!company || company.creditLimit == null) return null;
    return Math.max(0, company.creditLimit - company.outstanding);
  }, [company]);

  function resetQuoteForm() {
    setEditingQuoteId(null);
    setShowQuoteForm(false);
    setValidUntil("");
    setQuoteNotes("");
    setLines([emptyQuoteLineDraft()]);
    setActiveLineIdx(null);
  }

  function startCreateQuote() {
    setEditingQuoteId(null);
    setValidUntil("");
    setQuoteNotes("");
    setLines([emptyQuoteLineDraft()]);
    setActiveLineIdx(null);
    setShowQuoteForm(true);
  }

  function startEditQuote(quote: {
    id: string;
    status: string;
    validUntil: Date | string;
    notes: string | null;
    lines: Array<{
      label: string;
      qty: number;
      unitPrice: number;
      vatRateBp?: number | null;
      productId?: string | null;
    }>;
  }) {
    if (quote.status !== "DRAFT" && quote.status !== "SENT") {
      toast.error(fr.companies.quoteNotEditable);
      return;
    }
    setEditingQuoteId(quote.id);
    setValidUntil(dateLabel(quote.validUntil));
    setQuoteNotes(quote.notes ?? "");
    setLines(quoteLinesFromServer(quote.lines));
    setActiveLineIdx(null);
    setShowQuoteForm(true);
  }

  function quoteIsInvoiced(quoteId: string): boolean {
    if (!company) return false;
    return company.invoices.some(
      (inv) =>
        inv.quoteId === quoteId &&
        (inv.type === "FINAL" || inv.type === "GROUPED") &&
        inv.status !== "CANCELLED",
    );
  }

  function updateLine(idx: number, nextLine: QuoteLineDraft) {
    setLines((prev) => {
      const next = [...prev];
      next[idx] = nextLine;
      return next;
    });
  }

  function pickProduct(idx: number, product: CatalogProductHit) {
    setLines((prev) => {
      const current = prev[idx];
      if (!current) return prev;
      const next = [...prev];
      next[idx] = applyCatalogProductToLine(current, product);
      return next;
    });
    setActiveLineIdx(null);
  }

  function saveQuoteForm() {
    if (!validUntil) return;
    const iso = new Date(`${validUntil}T23:59:59`).toISOString();
    const payloadLines = quoteLineDraftsToPayload(lines);
    startTransition(async () => {
      try {
        if (editingQuoteId) {
          await updateQuoteDraftAction({
            quoteId: editingQuoteId,
            validUntil: iso,
            notes: quoteNotes.trim() ? quoteNotes.trim() : null,
            lines: payloadLines,
          });
        } else {
          await createQuoteAction({
            companyId,
            validUntil: iso,
            ...(quoteNotes.trim() ? { notes: quoteNotes.trim() } : {}),
            lines: payloadLines,
          });
        }
        toast.success(fr.common.save);
        resetQuoteForm();
        reload();
      } catch {
        toast.error(fr.common.error);
      }
    });
  }

  if (!company) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-8 w-48" />
        <Skeleton className="h-32 w-full rounded-xl" />
        <Skeleton className="h-64 w-full rounded-xl" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="space-y-4">
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="-ml-2"
          asChild
        >
          <Link href="/admin/entreprises">
            <ArrowLeft className="size-4" aria-hidden />
            {fr.common.back}
          </Link>
        </Button>

        <div className="border-border bg-card overflow-hidden rounded-xl border shadow-sm">
          <div className="flex flex-col gap-4 p-4 sm:flex-row sm:items-start sm:justify-between sm:p-5">
            <div className="flex min-w-0 items-start gap-3">
              <div className="bg-primary/10 text-primary flex size-11 shrink-0 items-center justify-center rounded-full">
                <Building2 className="size-5" aria-hidden />
              </div>
              <div className="min-w-0 space-y-1">
                <h1 className="truncate text-xl font-semibold tracking-tight">
                  {company.legalName}
                </h1>
                <p className="text-muted-foreground text-sm">
                  {[company.niu ? `NIU ${company.niu}` : null, company.address]
                    .filter(Boolean)
                    .join(" · ") || "—"}
                </p>
                <p className="text-muted-foreground text-xs">
                  {fr.companies.paymentTermsDays} :{" "}
                  {fr.companies.paymentTermsShort.replace(
                    "{n}",
                    String(company.paymentTermsDays),
                  )}
                </p>
              </div>
            </div>
          </div>

          <div className="border-border grid grid-cols-1 gap-px border-t bg-border sm:grid-cols-3">
            <div className="bg-card space-y-1 p-4">
              <p className="text-muted-foreground text-xs">
                {fr.companies.outstanding}
              </p>
              <MoneyDisplay amount={company.outstanding} size="lg" />
            </div>
            <div className="bg-card space-y-1 p-4">
              <p className="text-muted-foreground text-xs">
                {fr.companies.creditLimit}
              </p>
              <p className="text-lg font-semibold tabular-nums">
                {company.creditLimit != null
                  ? formatMoney(company.creditLimit)
                  : "—"}
              </p>
            </div>
            <div className="bg-card space-y-1 p-4">
              <p className="text-muted-foreground text-xs">
                {fr.companies.creditAvailable}
              </p>
              <p
                className={cn(
                  "text-lg font-semibold tabular-nums",
                  creditLeft != null && creditLeft === 0 && "text-destructive",
                )}
              >
                {creditLeft != null ? formatMoney(creditLeft) : "—"}
              </p>
            </div>
          </div>
        </div>
      </div>

      <Tabs value={tab} onValueChange={setTab} className="w-full">
        <TabsList className="grid w-full max-w-lg grid-cols-3">
          <TabsTrigger value="contacts">
            {fr.companies.contacts}
            <span className="text-muted-foreground ml-1 tabular-nums">
              ({company.contacts.length})
            </span>
          </TabsTrigger>
          <TabsTrigger value="quotes">
            {fr.companies.quotes}
            <span className="text-muted-foreground ml-1 tabular-nums">
              ({company.quotes.length})
            </span>
          </TabsTrigger>
          <TabsTrigger value="invoices">
            {fr.invoices.title}
            <span className="text-muted-foreground ml-1 tabular-nums">
              ({company.invoices.length})
            </span>
          </TabsTrigger>
        </TabsList>

        <TabsContent value="contacts" className="space-y-4 pt-4">
          {company.contacts.length === 0 ? (
            <p className="text-muted-foreground border-border rounded-xl border border-dashed py-10 text-center text-sm">
              {fr.companies.noContacts}
            </p>
          ) : (
            <ul className="divide-border divide-y rounded-xl border">
              {company.contacts.map((c) => (
                <li key={c.id} className="flex items-start gap-3 px-4 py-3">
                  <div className="bg-muted text-muted-foreground mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-full">
                    <UserRound className="size-4" aria-hidden />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="font-medium">{c.name}</p>
                      {c.isPrimary ? (
                        <Badge variant="secondary">
                          {fr.companies.primaryContact}
                        </Badge>
                      ) : null}
                    </div>
                    <p className="text-muted-foreground text-sm tabular-nums">
                      {c.phone}
                      {c.email ? ` · ${c.email}` : ""}
                    </p>
                  </div>
                </li>
              ))}
            </ul>
          )}

          <form
            className="border-border bg-muted/20 grid gap-3 rounded-xl border p-4 sm:grid-cols-2 lg:grid-cols-4"
            onSubmit={(e) => {
              e.preventDefault();
              startTransition(async () => {
                try {
                  await addContactAction({
                    companyId,
                    name: contact.name.trim(),
                    phone: contact.phone.trim(),
                    ...(contact.email.trim()
                      ? { email: contact.email.trim() }
                      : {}),
                    isPrimary: company.contacts.length === 0,
                  });
                  toast.success(fr.common.save);
                  setContact({ name: "", phone: "", email: "" });
                  reload();
                } catch {
                  toast.error(fr.common.error);
                }
              });
            }}
          >
            <p className="text-muted-foreground text-sm font-medium sm:col-span-2 lg:col-span-4">
              {fr.companies.addContact}
            </p>
            <div className="space-y-1.5">
              <Label htmlFor="contact-name">{fr.companies.contactName}</Label>
              <Input
                id="contact-name"
                value={contact.name}
                onChange={(e) => {
                  setContact((s) => ({ ...s, name: e.target.value }));
                }}
                required
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="contact-phone">{fr.companies.contactPhone}</Label>
              <Input
                id="contact-phone"
                value={contact.phone}
                onChange={(e) => {
                  setContact((s) => ({ ...s, phone: e.target.value }));
                }}
                required
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="contact-email">{fr.companies.contactEmail}</Label>
              <Input
                id="contact-email"
                type="email"
                value={contact.email}
                onChange={(e) => {
                  setContact((s) => ({ ...s, email: e.target.value }));
                }}
              />
            </div>
            <div className="flex items-end">
              <Button type="submit" className="w-full" disabled={pending}>
                <Plus className="size-4" aria-hidden />
                {fr.common.add}
              </Button>
            </div>
          </form>
        </TabsContent>

        <TabsContent value="quotes" className="space-y-4 pt-4">
          <div className="flex justify-end">
            <Button
              type="button"
              variant={showQuoteForm && !editingQuoteId ? "outline" : "default"}
              onClick={() => {
                if (showQuoteForm) {
                  resetQuoteForm();
                } else {
                  startCreateQuote();
                }
              }}
            >
              <Plus className="size-4" aria-hidden />
              {showQuoteForm
                ? fr.companies.hideNewQuote
                : fr.companies.showNewQuote}
            </Button>
          </div>

          {showQuoteForm ? (
            <div className="border-border bg-muted/20 space-y-4 rounded-xl border p-4">
              <p className="text-sm font-medium">
                {editingQuoteId
                  ? fr.companies.editQuote
                  : fr.companies.newQuote}
              </p>
              <div className="grid gap-3 md:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="validUntil">{fr.companies.validUntil}</Label>
                  <Input
                    id="validUntil"
                    type="date"
                    required
                    value={validUntil}
                    onChange={(e) => {
                      setValidUntil(e.target.value);
                    }}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="quoteNotes">{fr.companies.quoteNotes}</Label>
                  <Input
                    id="quoteNotes"
                    value={quoteNotes}
                    onChange={(e) => {
                      setQuoteNotes(e.target.value);
                    }}
                  />
                </div>
              </div>

              <div className="space-y-2">
                {lines.map((line, idx) => {
                  const suggestions =
                    activeLineIdx === idx
                      ? filterCatalogProducts(catalog, line.label)
                      : [];
                  return (
                    <div key={idx} className="space-y-1">
                      <div className="grid gap-2 sm:grid-cols-[1fr_5rem_8rem_auto]">
                        <div className="relative min-w-0">
                          <Input
                            placeholder={fr.catalog.searchProducts}
                            value={line.label}
                            onChange={(e) => {
                              updateLine(
                                idx,
                                setQuoteLineLabel(line, e.target.value),
                              );
                              setActiveLineIdx(idx);
                            }}
                            onFocus={() => {
                              setActiveLineIdx(idx);
                            }}
                            onBlur={() => {
                              window.setTimeout(() => {
                                setActiveLineIdx((current) =>
                                  current === idx ? null : current,
                                );
                              }, 150);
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
                                      pickProduct(idx, product);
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
                          ) : activeLineIdx === idx &&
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
                            updateLine(idx, { ...line, qty: e.target.value });
                          }}
                          required
                        />
                        <Input
                          inputMode="numeric"
                          placeholder={fr.companies.lineUnitPrice}
                          value={line.unitPrice}
                          onChange={(e) => {
                            updateLine(idx, {
                              ...line,
                              unitPrice: e.target.value,
                            });
                          }}
                          required
                        />
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          className="text-muted-foreground hover:text-destructive"
                          disabled={lines.length <= 1}
                          aria-label={fr.common.delete}
                          onClick={() => {
                            setLines(lines.filter((_, i) => i !== idx));
                            setActiveLineIdx(null);
                          }}
                        >
                          <Trash2 className="size-4" />
                        </Button>
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="flex flex-nowrap items-center justify-end gap-2">
                <Button
                  type="button"
                  variant="ghost"
                  className="shrink-0"
                  onClick={resetQuoteForm}
                >
                  {fr.companies.cancelEditQuote}
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  className="shrink-0"
                  onClick={() => {
                    setLines([...lines, emptyQuoteLineDraft()]);
                  }}
                >
                  {fr.companies.addQuoteLine}
                </Button>
                <Button
                  type="button"
                  className="shrink-0"
                  disabled={pending || !validUntil}
                  onClick={saveQuoteForm}
                >
                  {editingQuoteId ? fr.companies.saveQuote : fr.common.save}
                </Button>
              </div>
            </div>
          ) : null}

          {company.quotes.length === 0 ? (
            <p className="text-muted-foreground border-border rounded-xl border border-dashed py-10 text-center text-sm">
              {fr.companies.noQuotes}
            </p>
          ) : (
            <div className="border-border overflow-hidden rounded-xl border">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Statut</TableHead>
                    <TableHead className="text-right">Total</TableHead>
                    <TableHead className="hidden sm:table-cell">
                      {fr.companies.validUntil}
                    </TableHead>
                    <TableHead className="w-[1%] whitespace-nowrap" />
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {company.quotes.map((q) => {
                    const invoiced = quoteIsInvoiced(q.id);
                    const editable =
                      q.status === "DRAFT" || q.status === "SENT";
                    const convertible =
                      !invoiced &&
                      q.status !== "REFUSED" &&
                      q.status !== "EXPIRED";
                    return (
                      <TableRow key={q.id}>
                        <TableCell>
                          <div className="flex flex-wrap items-center gap-1.5">
                            <Badge
                              variant={
                                q.status === "ACCEPTED"
                                  ? "default"
                                  : q.status === "DRAFT"
                                    ? "outline"
                                    : "secondary"
                              }
                            >
                              {quoteStatusLabel(q.status)}
                            </Badge>
                            {invoiced ? (
                              <Badge variant="secondary">
                                {fr.companies.quoteAlreadyInvoiced}
                              </Badge>
                            ) : null}
                          </div>
                        </TableCell>
                        <TableCell className="text-right">
                          <MoneyDisplay amount={q.totalTtc} size="sm" />
                        </TableCell>
                        <TableCell className="text-muted-foreground hidden tabular-nums sm:table-cell">
                          {dateLabel(q.validUntil)}
                        </TableCell>
                        <TableCell className="w-[1%] whitespace-nowrap">
                          <div className="inline-flex flex-nowrap items-center justify-end gap-1">
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              className="shrink-0"
                              disabled={pending}
                              aria-label={fr.companies.downloadQuotePdf}
                              onClick={() => {
                                startTransition(async () => {
                                  try {
                                    const pdf = await downloadQuotePdfAction({
                                      quoteId: q.id,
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
                            {editable ? (
                              <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                className="shrink-0"
                                disabled={pending}
                                aria-label={fr.companies.editQuote}
                                onClick={() => {
                                  startEditQuote(q);
                                }}
                              >
                                <Pencil className="size-3.5" aria-hidden />
                                {fr.companies.editQuote}
                              </Button>
                            ) : null}
                            {editable ? (
                              <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                className="shrink-0"
                                disabled={pending}
                                onClick={() => {
                                  startTransition(async () => {
                                    try {
                                      await sendQuoteAction({ quoteId: q.id });
                                      toast.success(fr.companies.sendQuote);
                                      reload();
                                    } catch {
                                      toast.error(fr.common.error);
                                    }
                                  });
                                }}
                              >
                                <Send className="size-3.5" aria-hidden />
                                Envoyer
                              </Button>
                            ) : null}
                            {convertible ? (
                              <Button
                                type="button"
                                size="sm"
                                variant="default"
                                className="shrink-0"
                                disabled={pending}
                                onClick={() => {
                                  void (async () => {
                                    const ok = await confirm({
                                      title: fr.companies.convertConfirmTitle,
                                      description:
                                        fr.companies.convertConfirmDescription,
                                      confirmLabel:
                                        fr.companies.convertToInvoice,
                                      tone: "warning",
                                    });
                                    if (!ok) return;
                                    startTransition(async () => {
                                      try {
                                        await convertQuoteToInvoiceAction({
                                          quoteId: q.id,
                                        });
                                        toast.success(
                                          fr.companies.convertSuccess,
                                        );
                                        resetQuoteForm();
                                        reload();
                                        setTab("invoices");
                                      } catch {
                                        toast.error(fr.common.error);
                                      }
                                    });
                                  })();
                                }}
                              >
                                <FilePlus2 className="size-3.5" aria-hidden />
                                {fr.companies.convertToInvoice}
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
        </TabsContent>

        <TabsContent value="invoices" className="space-y-4 pt-4">
          {company.invoices.length === 0 ? (
            <p className="text-muted-foreground border-border rounded-xl border border-dashed py-10 text-center text-sm">
              {fr.companies.noInvoices}
            </p>
          ) : (
            <div className="border-border overflow-hidden rounded-xl border">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>{fr.invoices.number}</TableHead>
                    <TableHead className="hidden sm:table-cell">
                      {fr.invoices.type}
                    </TableHead>
                    <TableHead className="hidden md:table-cell">
                      {fr.invoices.dueDate}
                    </TableHead>
                    <TableHead className="text-right">
                      {fr.invoices.balance}
                    </TableHead>
                    <TableHead className="w-[1%] whitespace-nowrap" />
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {company.invoices.map((inv) => (
                    <TableRow key={inv.id}>
                      <TableCell className="font-medium tabular-nums">
                        {inv.number}
                        <p className="text-muted-foreground mt-0.5 text-xs sm:hidden">
                          {inv.type} · {dateLabel(inv.dueDate)}
                        </p>
                      </TableCell>
                      <TableCell className="hidden sm:table-cell">
                        <Badge variant="outline">{inv.type}</Badge>
                      </TableCell>
                      <TableCell className="text-muted-foreground hidden tabular-nums md:table-cell">
                        {dateLabel(inv.dueDate)}
                      </TableCell>
                      <TableCell className="text-right">
                        <MoneyDisplay amount={inv.totalTtc} size="sm" />
                      </TableCell>
                      <TableCell className="w-[1%] whitespace-nowrap">
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          className="shrink-0"
                          disabled={pending}
                          aria-label={fr.companies.downloadInvoicePdf}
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
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </TabsContent>
      </Tabs>
    </div>
  );
}
