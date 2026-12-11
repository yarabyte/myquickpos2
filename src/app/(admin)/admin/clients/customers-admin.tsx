"use client";

import dynamic from "next/dynamic";
import {
  Download,
  Pencil,
  Plus,
  QrCode,
  Search,
  Trash2,
  UserPlus,
} from "lucide-react";
import { useCallback, useEffect, useState, useTransition } from "react";
import { toast } from "sonner";
import {
  anonymizeCustomerAction,
  createExpressCustomerAction,
  exportCustomersCsvAction,
  getCustomerAction,
  listCustomersAction,
  resolveCustomerQrAction,
  searchCustomersAction,
  updateCustomerAction,
} from "@/app/actions/customers";
import { useConfirm } from "@/components/app/confirm-dialog";
import { EmptyState } from "@/components/app/empty-state";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogFooter,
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
import { fr } from "@/i18n/fr";
import { normalizePhone } from "@/lib/phone";

const QrScanner = dynamic(
  () => import("@/components/app/qr-scanner").then((m) => m.QrScanner),
  { ssr: false },
);

type Row = {
  id: string;
  customerNumber: string | null;
  firstName: string | null;
  lastName: string | null;
  phoneMasked: string;
  tags: string[];
};

function mapCustomerError(reason: string): string {
  return (
    fr.customers.errors[reason as keyof typeof fr.customers.errors] ??
    fr.common.error
  );
}

function toE164(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const candidate = trimmed.startsWith("+")
    ? trimmed
    : trimmed.startsWith("237")
      ? `+${trimmed}`
      : `+237${trimmed.replace(/^0+/, "")}`;
  return normalizePhone(candidate);
}

function nationalFromE164(phone: string): string {
  if (phone.startsWith("+237")) return phone.slice(4);
  return phone.replace(/^\+/, "");
}

function displayName(row: Row): string {
  return `${row.firstName ?? ""} ${row.lastName ?? ""}`.trim() || "—";
}

function initials(row: Row): string {
  const a = (row.firstName ?? "").trim().charAt(0);
  const b = (row.lastName ?? "").trim().charAt(0);
  return `${a}${b}`.toUpperCase() || "?";
}

export function CustomersAdmin() {
  const confirm = useConfirm();
  const [rows, setRows] = useState<Row[]>([]);
  const [total, setTotal] = useState(0);
  const [search, setSearch] = useState("");
  const [loaded, setLoaded] = useState(false);
  const [pending, startTransition] = useTransition();
  const [showScanner, setShowScanner] = useState(false);
  const [showCreate, setShowCreate] = useState(false);
  const [express, setExpress] = useState({
    phone: "",
    firstName: "",
    lastName: "",
  });
  const [editId, setEditId] = useState<string | null>(null);
  const [editForm, setEditForm] = useState({
    firstName: "",
    lastName: "",
    phone: "",
  });

  const reload = useCallback(() => {
    startTransition(async () => {
      try {
        const res = await listCustomersAction({
          search: search.trim().length >= 2 ? search : undefined,
        });
        setRows(res.items);
        setTotal(res.total);
      } catch {
        toast.error(fr.common.error);
      } finally {
        setLoaded(true);
      }
    });
  }, [search]);

  useEffect(() => {
    reload();
  }, [reload]);

  function submitCreate() {
    startTransition(async () => {
      const e164 = toE164(express.phone);
      if (!e164) {
        toast.error(fr.customers.errors.INVALID_PHONE);
        return;
      }
      try {
        const created = await createExpressCustomerAction({
          ...express,
          firstName: express.firstName.trim(),
          lastName: express.lastName.trim(),
          phone: e164,
        });
        if (!created.ok) {
          toast.error(mapCustomerError(created.reason));
          return;
        }
        toast.success(
          fr.customers.created.replace(
            "{number}",
            created.customerNumber ?? "",
          ),
        );
        setExpress({ phone: "", firstName: "", lastName: "" });
        setShowCreate(false);
        reload();
      } catch {
        toast.error(fr.common.error);
      }
    });
  }

  function openEdit(row: Row) {
    startTransition(async () => {
      try {
        const detail = await getCustomerAction({ id: row.id });
        setEditId(detail.id);
        setEditForm({
          firstName: detail.firstName ?? "",
          lastName: detail.lastName ?? "",
          phone: nationalFromE164(detail.phone),
        });
      } catch {
        toast.error(fr.customers.errors.NOT_FOUND);
      }
    });
  }

  function submitEdit() {
    if (!editId) return;
    startTransition(async () => {
      const e164 = toE164(editForm.phone);
      if (!e164) {
        toast.error(fr.customers.errors.INVALID_PHONE);
        return;
      }
      try {
        const updated = await updateCustomerAction({
          id: editId,
          firstName: editForm.firstName.trim(),
          lastName: editForm.lastName.trim(),
          phone: e164,
        });
        if (!updated.ok) {
          toast.error(mapCustomerError(updated.reason));
          return;
        }
        toast.success(fr.customers.updated);
        setEditId(null);
        reload();
      } catch {
        toast.error(fr.common.error);
      }
    });
  }

  async function removeCustomer(row: Row) {
    const ok = await confirm({
      title: fr.customers.deleteTitle,
      description: fr.customers.deleteDescription,
      confirmLabel: fr.common.delete,
      tone: "danger",
    });
    if (!ok) return;

    startTransition(async () => {
      try {
        const res = await anonymizeCustomerAction({ id: row.id });
        if (!res.ok) {
          toast.error(mapCustomerError(res.reason));
          return;
        }
        toast.success(fr.customers.deleted);
        if (editId === row.id) setEditId(null);
        reload();
      } catch {
        toast.error(fr.common.error);
      }
    });
  }

  const searching = search.trim().length >= 2;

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
            placeholder={fr.customers.search}
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
            }}
            aria-label={fr.common.search}
          />
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => {
              setShowScanner(true);
            }}
          >
            <QrCode className="size-4" aria-hidden />
            {fr.customers.scanQr}
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={pending}
            onClick={() => {
              startTransition(async () => {
                try {
                  const res = await exportCustomersCsvAction({});
                  const blob = new Blob([res.csv], {
                    type: "text/csv;charset=utf-8",
                  });
                  const url = URL.createObjectURL(blob);
                  const a = document.createElement("a");
                  a.href = url;
                  a.download = "clients.csv";
                  a.click();
                  URL.revokeObjectURL(url);
                  toast.success(fr.customers.export);
                } catch {
                  toast.error(fr.common.error);
                }
              });
            }}
          >
            <Download className="size-4" aria-hidden />
            {fr.customers.export}
          </Button>
          <Button
            type="button"
            variant={showCreate ? "outline" : "default"}
            size="sm"
            onClick={() => {
              setShowCreate((v) => !v);
            }}
          >
            <Plus className="size-4" aria-hidden />
            {showCreate ? fr.customers.hideCreate : fr.customers.showCreate}
          </Button>
        </div>
      </div>

      {showCreate ? (
        <form
          className="border-border bg-muted/20 space-y-4 rounded-xl border p-4"
          onSubmit={(e) => {
            e.preventDefault();
            submitCreate();
          }}
        >
          <div className="flex items-center gap-2">
            <UserPlus className="text-muted-foreground size-4" aria-hidden />
            <h2 className="text-sm font-semibold">
              {fr.customers.expressCreate}
            </h2>
          </div>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4 lg:items-end">
            <div className="space-y-1.5">
              <Label htmlFor="cust-first">{fr.customers.firstName}</Label>
              <Input
                id="cust-first"
                autoComplete="given-name"
                value={express.firstName}
                onChange={(e) => {
                  setExpress((s) => ({ ...s, firstName: e.target.value }));
                }}
                required
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="cust-last">{fr.customers.lastName}</Label>
              <Input
                id="cust-last"
                autoComplete="family-name"
                value={express.lastName}
                onChange={(e) => {
                  setExpress((s) => ({ ...s, lastName: e.target.value }));
                }}
                required
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="cust-phone">{fr.customers.phone}</Label>
              <div className="flex gap-2">
                <span className="bg-muted text-muted-foreground flex items-center rounded-md px-3 text-sm tabular-nums">
                  +237
                </span>
                <Input
                  id="cust-phone"
                  className="min-w-0 flex-1"
                  inputMode="tel"
                  autoComplete="tel"
                  placeholder={fr.customers.phonePlaceholder}
                  value={express.phone}
                  onChange={(e) => {
                    setExpress((s) => ({ ...s, phone: e.target.value }));
                  }}
                  required
                />
              </div>
            </div>
            <Button type="submit" disabled={pending} className="w-full">
              {fr.common.add}
            </Button>
          </div>
        </form>
      ) : null}

      <div className="flex items-center justify-between gap-2">
        <p className="text-muted-foreground text-xs tabular-nums">
          {fr.customers.count.replace("{n}", String(total))}
        </p>
      </div>

      {!loaded ? (
        <div className="space-y-2">
          <Skeleton className="h-10 w-full rounded-lg" />
          <Skeleton className="h-10 w-full rounded-lg" />
          <Skeleton className="h-10 w-full rounded-lg" />
        </div>
      ) : rows.length === 0 ? (
        <div className="border-border rounded-xl border border-dashed">
          {searching ? (
            <EmptyState title={fr.customers.emptySearch} />
          ) : (
            <EmptyState
              title={fr.customers.emptyTitle}
              description={fr.customers.emptyDescription}
              actionLabel={fr.customers.showCreate}
              onAction={() => {
                setShowCreate(true);
              }}
            />
          )}
        </div>
      ) : (
        <div className="border-border overflow-hidden rounded-xl border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="w-[7rem]">
                  {fr.customers.colNumber}
                </TableHead>
                <TableHead>{fr.customers.colName}</TableHead>
                <TableHead>{fr.customers.colPhone}</TableHead>
                <TableHead className="hidden sm:table-cell">
                  {fr.customers.colTags}
                </TableHead>
                <TableHead className="w-[5.5rem] text-right">
                  <span className="sr-only">{fr.customers.colActions}</span>
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((r) => (
                <TableRow key={r.id}>
                  <TableCell className="font-mono text-xs tabular-nums">
                    {r.customerNumber ?? "—"}
                  </TableCell>
                  <TableCell>
                    <div className="flex items-center gap-2.5">
                      <span
                        className="bg-muted text-muted-foreground flex size-8 shrink-0 items-center justify-center rounded-full text-xs font-medium"
                        aria-hidden
                      >
                        {initials(r)}
                      </span>
                      <span className="font-medium">{displayName(r)}</span>
                    </div>
                  </TableCell>
                  <TableCell className="tabular-nums text-sm">
                    {r.phoneMasked}
                  </TableCell>
                  <TableCell className="hidden sm:table-cell">
                    {r.tags.length === 0 ? (
                      <span className="text-muted-foreground">—</span>
                    ) : (
                      <div className="flex flex-wrap gap-1">
                        {r.tags.map((tag) => (
                          <Badge key={tag} variant="outline">
                            {tag}
                          </Badge>
                        ))}
                      </div>
                    )}
                  </TableCell>
                  <TableCell className="text-right">
                    <div className="flex justify-end gap-0.5">
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="size-8"
                        disabled={pending}
                        aria-label={`${fr.common.edit} ${displayName(r)}`}
                        onClick={() => {
                          openEdit(r);
                        }}
                      >
                        <Pencil className="size-3.5" />
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="text-muted-foreground hover:text-destructive size-8"
                        disabled={pending}
                        aria-label={`${fr.common.delete} ${displayName(r)}`}
                        onClick={() => {
                          void removeCustomer(r);
                        }}
                      >
                        <Trash2 className="size-3.5" />
                      </Button>
                    </div>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}

      {pending && loaded ? (
        <p className="text-muted-foreground text-xs" aria-live="polite">
          {fr.common.loading}
        </p>
      ) : null}

      <Dialog
        open={editId !== null}
        onOpenChange={(open) => {
          if (!open) setEditId(null);
        }}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{fr.customers.editTitle}</DialogTitle>
          </DialogHeader>
          <form
            className="grid gap-3 py-2"
            onSubmit={(e) => {
              e.preventDefault();
              submitEdit();
            }}
          >
            <div className="space-y-1.5">
              <Label htmlFor="edit-cust-first">{fr.customers.firstName}</Label>
              <Input
                id="edit-cust-first"
                autoComplete="given-name"
                value={editForm.firstName}
                onChange={(e) => {
                  setEditForm((s) => ({ ...s, firstName: e.target.value }));
                }}
                required
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="edit-cust-last">{fr.customers.lastName}</Label>
              <Input
                id="edit-cust-last"
                autoComplete="family-name"
                value={editForm.lastName}
                onChange={(e) => {
                  setEditForm((s) => ({ ...s, lastName: e.target.value }));
                }}
                required
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="edit-cust-phone">{fr.customers.phone}</Label>
              <div className="flex gap-2">
                <span className="bg-muted text-muted-foreground flex items-center rounded-md px-3 text-sm tabular-nums">
                  +237
                </span>
                <Input
                  id="edit-cust-phone"
                  className="min-w-0 flex-1"
                  inputMode="tel"
                  autoComplete="tel"
                  placeholder={fr.customers.phonePlaceholder}
                  value={editForm.phone}
                  onChange={(e) => {
                    setEditForm((s) => ({ ...s, phone: e.target.value }));
                  }}
                  required
                />
              </div>
            </div>
            <DialogFooter className="gap-2 sm:gap-0">
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  setEditId(null);
                }}
              >
                {fr.common.cancel}
              </Button>
              <Button type="submit" disabled={pending}>
                {fr.common.save}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {showScanner ? (
        <QrScanner
          onClose={() => {
            setShowScanner(false);
          }}
          onScan={(token) => {
            setShowScanner(false);
            startTransition(async () => {
              try {
                const customer = await resolveCustomerQrAction({ token });
                const name =
                  `${customer.firstName ?? ""} ${customer.lastName ?? ""}`.trim();
                toast.success(
                  fr.customers.qrFound
                    .replace("{number}", customer.customerNumber ?? "")
                    .replace("{name}", name || "—"),
                );
                const hits = await searchCustomersAction({
                  query: customer.customerNumber ?? customer.id.slice(0, 8),
                });
                setRows(hits.map((h) => ({ ...h, tags: [] })));
                setTotal(hits.length);
                if (customer.customerNumber) {
                  setSearch(customer.customerNumber);
                }
              } catch {
                toast.error(fr.customers.qrInvalid);
              }
            });
          }}
        />
      ) : null}
    </div>
  );
}
