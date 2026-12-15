"use client";

import Link from "next/link";
import {
  ArrowLeft,
  Building2,
  Download,
  Eye,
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
import {
  addContactAction,
  getCompanyAction,
  removeCompanyContactAction,
  updateCompanyAction,
  updateCompanyContactAction,
} from "@/app/actions/companies";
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
import { PdfPreviewDialog } from "@/components/app/pdf-preview-dialog";
import { QuoteDraftPreview } from "@/components/app/quote-draft-preview";
import { QuoteLinesEditor } from "@/components/app/quote-lines-editor";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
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
import { downloadPdfBase64 } from "@/lib/pdf-client";
import { cn } from "@/lib/utils";
import {
  emptyQuoteLineDraft,
  quoteDraftTotalTtc,
  quoteLineDraftsToPayload,
  quoteLinesFromServer,
  type CatalogProductHit,
  type QuoteLineDraft,
} from "@/server/domain/quote-lines";

type PdfPreviewState = {
  title: string;
  base64: string | null;
  filename: string | null;
  loading: boolean;
  error: boolean;
};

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
    isPrimary: false,
  });
  const [editingContactId, setEditingContactId] = useState<string | null>(null);
  const [showCompanyEdit, setShowCompanyEdit] = useState(false);
  const [companyForm, setCompanyForm] = useState({
    legalName: "",
    niu: "",
    address: "",
    paymentTermsDays: "30",
    creditLimit: "",
  });
  const [validUntil, setValidUntil] = useState("");
  const [quoteNotes, setQuoteNotes] = useState("");
  const [lines, setLines] = useState<QuoteLineDraft[]>([emptyQuoteLineDraft()]);
  const [catalog, setCatalog] = useState<CatalogProductHit[]>([]);
  const [activeLineId, setActiveLineId] = useState<string | null>(null);
  const [pdfPreview, setPdfPreview] = useState<PdfPreviewState | null>(null);
  const [draftPreviewOpen, setDraftPreviewOpen] = useState(false);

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

  const liveQuoteTotalTtc = useMemo(() => quoteDraftTotalTtc(lines), [lines]);

  function resetContactForm() {
    setEditingContactId(null);
    setContact({ name: "", phone: "", email: "", isPrimary: false });
  }

  function startEditCompany() {
    if (!company) return;
    setCompanyForm({
      legalName: company.legalName,
      niu: company.niu ?? "",
      address: company.address ?? "",
      paymentTermsDays: String(company.paymentTermsDays),
      creditLimit:
        company.creditLimit != null ? String(company.creditLimit) : "",
    });
    setShowCompanyEdit(true);
  }

  function startEditContact(c: {
    id: string;
    name: string;
    phone: string;
    email: string | null;
    isPrimary: boolean;
  }) {
    setEditingContactId(c.id);
    setContact({
      name: c.name,
      phone: c.phone,
      email: c.email ?? "",
      isPrimary: c.isPrimary,
    });
  }

  function saveCompanyForm() {
    if (!companyForm.legalName.trim()) return;
    startTransition(async () => {
      try {
        await updateCompanyAction({
          id: companyId,
          legalName: companyForm.legalName.trim(),
          niu: companyForm.niu.trim() ? companyForm.niu.trim() : null,
          address: companyForm.address.trim()
            ? companyForm.address.trim()
            : null,
          paymentTermsDays:
            Number.parseInt(companyForm.paymentTermsDays, 10) || 0,
          creditLimit: companyForm.creditLimit.trim()
            ? Number.parseInt(companyForm.creditLimit, 10) || 0
            : null,
        });
        toast.success(fr.common.save);
        setShowCompanyEdit(false);
        reload();
      } catch {
        toast.error(fr.common.error);
      }
    });
  }

  function saveContactForm() {
    if (!contact.name.trim() || !contact.phone.trim()) return;
    startTransition(async () => {
      try {
        if (editingContactId) {
          await updateCompanyContactAction({
            contactId: editingContactId,
            name: contact.name.trim(),
            phone: contact.phone.trim(),
            email: contact.email.trim() ? contact.email.trim() : null,
            isPrimary: contact.isPrimary,
          });
        } else {
          await addContactAction({
            companyId,
            name: contact.name.trim(),
            phone: contact.phone.trim(),
            ...(contact.email.trim() ? { email: contact.email.trim() } : {}),
            isPrimary:
              contact.isPrimary || (company?.contacts.length ?? 0) === 0,
          });
        }
        toast.success(fr.common.save);
        resetContactForm();
        reload();
      } catch {
        toast.error(fr.common.error);
      }
    });
  }

  function resetQuoteForm() {
    setEditingQuoteId(null);
    setShowQuoteForm(false);
    setValidUntil("");
    setQuoteNotes("");
    setLines([emptyQuoteLineDraft()]);
    setActiveLineId(null);
  }

  function startCreateQuote() {
    setEditingQuoteId(null);
    setValidUntil("");
    setQuoteNotes("");
    setLines([emptyQuoteLineDraft()]);
    setActiveLineId(null);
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
    setActiveLineId(null);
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

  function openQuotePdfPreview(quoteId: string) {
    setPdfPreview({
      title: fr.companies.previewQuote,
      base64: null,
      filename: null,
      loading: true,
      error: false,
    });
    startTransition(async () => {
      try {
        const pdf = await downloadQuotePdfAction({ quoteId });
        setPdfPreview({
          title: fr.companies.previewQuote,
          base64: pdf.base64,
          filename: pdf.filename,
          loading: false,
          error: false,
        });
      } catch {
        setPdfPreview({
          title: fr.companies.previewQuote,
          base64: null,
          filename: null,
          loading: false,
          error: true,
        });
        toast.error(fr.common.error);
      }
    });
  }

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
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="shrink-0 self-start"
              disabled={pending}
              onClick={() => {
                if (showCompanyEdit) {
                  setShowCompanyEdit(false);
                } else {
                  startEditCompany();
                }
              }}
            >
              <Pencil className="size-3.5" aria-hidden />
              {showCompanyEdit
                ? fr.companies.cancelEditCompany
                : fr.companies.editCompany}
            </Button>
          </div>

          {showCompanyEdit ? (
            <form
              className="border-border grid gap-3 border-t p-4 sm:grid-cols-2 sm:p-5"
              onSubmit={(e) => {
                e.preventDefault();
                saveCompanyForm();
              }}
            >
              <div className="space-y-1.5 sm:col-span-2">
                <Label htmlFor="company-legalName">
                  {fr.companies.legalName}
                </Label>
                <Input
                  id="company-legalName"
                  value={companyForm.legalName}
                  onChange={(e) => {
                    setCompanyForm((s) => ({
                      ...s,
                      legalName: e.target.value,
                    }));
                  }}
                  required
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="company-niu">{fr.companies.niu}</Label>
                <Input
                  id="company-niu"
                  value={companyForm.niu}
                  onChange={(e) => {
                    setCompanyForm((s) => ({ ...s, niu: e.target.value }));
                  }}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="company-address">{fr.companies.address}</Label>
                <Input
                  id="company-address"
                  value={companyForm.address}
                  onChange={(e) => {
                    setCompanyForm((s) => ({ ...s, address: e.target.value }));
                  }}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="company-terms">
                  {fr.companies.paymentTermsDays}
                </Label>
                <Input
                  id="company-terms"
                  inputMode="numeric"
                  value={companyForm.paymentTermsDays}
                  onChange={(e) => {
                    setCompanyForm((s) => ({
                      ...s,
                      paymentTermsDays: e.target.value,
                    }));
                  }}
                  required
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="company-credit">
                  {fr.companies.creditLimit}
                </Label>
                <Input
                  id="company-credit"
                  inputMode="numeric"
                  value={companyForm.creditLimit}
                  onChange={(e) => {
                    setCompanyForm((s) => ({
                      ...s,
                      creditLimit: e.target.value,
                    }));
                  }}
                  placeholder="—"
                />
              </div>
              <div className="flex justify-end gap-2 sm:col-span-2">
                <Button
                  type="button"
                  variant="ghost"
                  disabled={pending}
                  onClick={() => {
                    setShowCompanyEdit(false);
                  }}
                >
                  {fr.companies.cancelEditCompany}
                </Button>
                <Button type="submit" disabled={pending}>
                  {fr.companies.saveCompany}
                </Button>
              </div>
            </form>
          ) : null}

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
                  <div className="flex shrink-0 items-center gap-1">
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={pending}
                      aria-label={fr.companies.editContact}
                      onClick={() => {
                        startEditContact(c);
                      }}
                    >
                      <Pencil className="size-3.5" aria-hidden />
                      {fr.common.edit}
                    </Button>
                    <Button
                      type="button"
                      size="icon"
                      variant="ghost"
                      className="text-muted-foreground hover:text-destructive"
                      disabled={pending}
                      aria-label={fr.companies.deleteContact}
                      onClick={() => {
                        void (async () => {
                          const ok = await confirm({
                            title: fr.companies.deleteContactConfirmTitle,
                            description:
                              fr.companies.deleteContactConfirmDescription,
                            confirmLabel: fr.common.delete,
                            tone: "danger",
                          });
                          if (!ok) return;
                          startTransition(async () => {
                            try {
                              await removeCompanyContactAction({
                                contactId: c.id,
                              });
                              if (editingContactId === c.id) {
                                resetContactForm();
                              }
                              toast.success(fr.common.save);
                              reload();
                            } catch {
                              toast.error(fr.common.error);
                            }
                          });
                        })();
                      }}
                    >
                      <Trash2 className="size-4" aria-hidden />
                    </Button>
                  </div>
                </li>
              ))}
            </ul>
          )}

          <form
            className="border-border bg-muted/20 grid gap-3 rounded-xl border p-4 sm:grid-cols-2 lg:grid-cols-4"
            onSubmit={(e) => {
              e.preventDefault();
              saveContactForm();
            }}
          >
            <p className="text-muted-foreground text-sm font-medium sm:col-span-2 lg:col-span-4">
              {editingContactId
                ? fr.companies.editContact
                : fr.companies.addContact}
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
            <div className="flex flex-col justify-end gap-2">
              <label className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  className="size-4 accent-primary"
                  checked={contact.isPrimary}
                  onChange={(e) => {
                    setContact((s) => ({
                      ...s,
                      isPrimary: e.target.checked,
                    }));
                  }}
                />
                {fr.companies.setPrimaryContact}
              </label>
              <div className="flex gap-2">
                {editingContactId ? (
                  <Button
                    type="button"
                    variant="ghost"
                    className="flex-1"
                    disabled={pending}
                    onClick={resetContactForm}
                  >
                    {fr.common.cancel}
                  </Button>
                ) : null}
                <Button type="submit" className="flex-1" disabled={pending}>
                  {editingContactId ? (
                    fr.companies.saveContact
                  ) : (
                    <>
                      <Plus className="size-4" aria-hidden />
                      {fr.common.add}
                    </>
                  )}
                </Button>
              </div>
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

              <QuoteLinesEditor
                lines={lines}
                catalog={catalog}
                activeLineId={activeLineId}
                onActiveLineIdChange={setActiveLineId}
                onActiveLineBlur={(clientId) => {
                  setActiveLineId((current) =>
                    current === clientId ? null : current,
                  );
                }}
                onChange={setLines}
              />

              <div className="border-border flex items-baseline justify-between gap-3 border-t pt-3">
                <span className="text-sm font-medium">
                  {fr.companies.quoteTotalTtc}
                </span>
                <span aria-live="polite">
                  <MoneyDisplay amount={liveQuoteTotalTtc} size="lg" />
                </span>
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
                    setDraftPreviewOpen(true);
                  }}
                >
                  <Eye className="size-4" aria-hidden />
                  {fr.companies.preview}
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
                              aria-label={fr.companies.previewQuote}
                              onClick={() => {
                                openQuotePdfPreview(q.id);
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
                                  void (async () => {
                                    const ok = await confirm({
                                      title: fr.companies.sendConfirmTitle,
                                      description:
                                        fr.companies.sendConfirmDescription,
                                      confirmLabel:
                                        fr.companies.sendConfirmLabel,
                                      tone: "warning",
                                    });
                                    if (!ok) return;
                                    startTransition(async () => {
                                      try {
                                        await sendQuoteAction({
                                          quoteId: q.id,
                                        });
                                        toast.success(fr.companies.sendQuote);
                                        reload();
                                      } catch {
                                        toast.error(fr.common.error);
                                      }
                                    });
                                  })();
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
                        <div className="inline-flex flex-nowrap items-center justify-end gap-1">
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
                        </div>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </TabsContent>
      </Tabs>

      <Dialog open={draftPreviewOpen} onOpenChange={setDraftPreviewOpen}>
        <DialogContent className="flex max-h-[min(92vh,900px)] w-[min(96vw,720px)] max-w-[min(96vw,720px)] flex-col gap-3 overflow-hidden p-4 sm:max-w-[min(96vw,720px)] sm:p-5">
          <DialogHeader className="shrink-0 pr-8">
            <DialogTitle>{fr.companies.quoteDraftPreview}</DialogTitle>
            <DialogDescription className="sr-only">
              {fr.companies.quoteDraftPreview}
            </DialogDescription>
          </DialogHeader>
          <div className="min-h-0 flex-1 overflow-y-auto">
            <QuoteDraftPreview
              companyName={company.legalName}
              companyAddress={company.address}
              companyNiu={company.niu}
              validUntil={validUntil}
              notes={quoteNotes}
              lines={lines}
            />
          </div>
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
