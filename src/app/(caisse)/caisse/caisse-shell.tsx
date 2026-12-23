"use client";

import dynamic from "next/dynamic";
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useTransition,
} from "react";
import {
  ArrowLeft,
  ChevronDown,
  ChevronUp,
  Minus,
  Plus,
  ScanLine,
  Search,
  Store,
  Ticket,
} from "lucide-react";
import { toast } from "sonner";
import { v7 as uuidv7 } from "uuid";
import {
  closeCashSessionAction,
  getCaisseOrderAction,
  openCashSessionAction,
  refreshCashSessionAction,
} from "@/app/actions/cash";
import {
  addOrderLineAction,
  discardEmptyPartyAction,
  listOpenOrdersAction,
  openOrderAction,
  removeDraftLineAction,
  sendOrderAction,
  updateLineQtyAction,
  voidOrderLineAction,
} from "@/app/actions/orders";
import { collectPaymentsAction } from "@/app/actions/payments";
import { printAdditionAction, reprintTicketAction } from "@/app/actions/print";
import { applyVoucherToOrderAction } from "@/app/actions/vouchers";
import { CompanyIdentify } from "@/components/app/company-identify";
import { ManagerApprovalDialog } from "@/components/app/manager-approval-dialog";
import { MoneyDisplay } from "@/components/app/money-display";
import { OfflineRuntime } from "@/components/app/offline-runtime";
import { LanHubSettings } from "@/components/app/lan-hub-settings";
import { useLanCashierBridge } from "@/components/app/use-lan-cashier";
import { OrderCustomerBar } from "@/components/app/order-customer-bar";
import { SellVouchersDialog } from "@/components/app/sell-vouchers-dialog";

const QrScanner = dynamic(
  () => import("@/components/app/qr-scanner").then((m) => m.QrScanner),
  { ssr: false },
);
import { OrderTicket, orderLinesTotal } from "@/components/app/order-ticket";
import { PaymentPad, type PaymentDraft } from "@/components/app/payment-pad";
import { ProductTile } from "@/components/app/product-tile";
import { TableGrid, type TableGridItem } from "@/components/app/table-grid";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ScrollArea } from "@/components/ui/scroll-area";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import { fr } from "@/i18n/fr";
import { dispatchPrint } from "@/lib/dispatch-print";
import { formatMoney, type Money } from "@/lib/money";
import { isNetworkFailure } from "@/lib/lan-relay-logic";
import { LanHubError, payHubCash } from "@/lib/lan-relay";
import {
  loadPrintAgentToken,
  probePrintAgent,
  probePrintAgentDetailed,
  storePrintAgentToken,
  type PrintAgentStatus,
} from "@/lib/print-agent-client";
import { playBillRequestedSound } from "@/lib/ui-sound";
import { cn } from "@/lib/utils";
import { shouldRemindBillRequest } from "@/server/domain/bill-alert";
import { orderHasActiveLines } from "@/server/domain/order-lines";
import { effectivePartyLabel } from "@/server/domain/party-label";
import {
  aggregateFloorSummary,
  deriveFloorStatuses,
  type FloorTableStatus,
} from "@/server/domain/table-floor-status";
import {
  groupWaitingByTable,
  type WaitingParty,
} from "@/server/domain/waiting-queue";
import {
  isActionOk,
  type CashSessionView,
  type PosCategory,
  type PosOrder,
  type PosProduct,
  type PosTable,
} from "@/types/pos-ui";

type Props = {
  initialSession: CashSessionView | null;
  tables: PosTable[];
  categories: PosCategory[];
  products: PosProduct[];
};

type PartyChoice = {
  id: string;
  partyLabel: string;
  covers: number;
  totalTtc: Money;
  status: PosOrder["status"];
  billRequested: boolean;
};

type WaitingOrder = WaitingParty & {
  status: PosOrder["status"];
  totalTtc: Money;
};

const doualaTimeFmt = new Intl.DateTimeFormat("fr-FR", {
  timeZone: "Africa/Douala",
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
});

function formatWaiterName(
  waiter:
    { firstName: string | null; lastName: string | null } | null | undefined,
): string | undefined {
  if (!waiter) return undefined;
  const name = [waiter.firstName, waiter.lastName]
    .filter((p): p is string => Boolean(p?.trim()))
    .join(" ")
    .trim();
  return name || undefined;
}

function resolveOrderSentAt(order: {
  status: string;
  createdAt: Date | string;
  updatedAt: Date | string;
  lines: Array<{ status: string; sentAt: Date | string | null }>;
}): string {
  const sentTimes = order.lines
    .filter((l) => l.status === "SENT" && l.sentAt)
    .map((l) => new Date(l.sentAt as Date | string).getTime())
    .filter((t) => Number.isFinite(t));
  if (sentTimes.length > 0) {
    return new Date(Math.max(...sentTimes)).toISOString();
  }
  if (order.status === "SENT") {
    return new Date(order.updatedAt).toISOString();
  }
  return new Date(order.createdAt).toISOString();
}

function waitingPartyMeta(w: WaitingParty): string {
  const statusText = w.billRequested
    ? fr.salle.billRequested
    : w.status === "SENT"
      ? fr.salle.atCashier
      : fr.salle.orderInProgress;
  return [
    statusText,
    w.covers > 0 ? fr.salle.coversShort.replace("{n}", String(w.covers)) : null,
    w.waiterName ?? null,
    w.sentAtIso ? doualaTimeFmt.format(new Date(w.sentAtIso)) : null,
    w.companyName ?? null,
  ]
    .filter(Boolean)
    .join(" · ");
}

function waitingActionLabel(w: WaitingParty): string {
  return w.billRequested || w.status === "SENT"
    ? fr.caisse.collect
    : fr.caisse.openOrder;
}

type PendingCollect = {
  drafts: PaymentDraft[];
  mode: "pay" | "account";
};

const METHOD_LABELS: Record<PaymentDraft["method"], string> = {
  CASH: fr.caisse.cash,
  ORANGE_MONEY: fr.caisse.orangeMoney,
  MTN_MOMO: fr.caisse.mtnMomo,
  CARD: fr.caisse.card,
  COMPANY_ACCOUNT: fr.caisse.companyAccount,
};

function mapServerOrder(raw: {
  id: string;
  tableId: string | null;
  status: string;
  version: number;
  covers: number;
  outlet?: string;
  customerId?: string | null;
  customer?: {
    id: string;
    customerNumber: string | null;
    firstName: string | null;
    lastName: string | null;
  } | null;
  companyId?: string | null;
  company?: { legalName: string } | null;
  partyLabel?: string | null;
  billRequestedAt?: Date | string | null;
  table?: { number: number } | null;
  lines: Array<{
    id: string;
    qty: number;
    unitPrice: number;
    status: string;
    comment: string | null;
    productId: string;
    product: { name: string };
    options?: unknown;
  }>;
}): PosOrder {
  const lines = raw.lines.map((l) => {
    const optionNames = Array.isArray(l.options)
      ? (l.options as Array<{ name?: string }>)
          .map((o) => o.name)
          .filter((n): n is string => Boolean(n))
      : undefined;
    return {
      id: l.id,
      productId: l.productId,
      qty: l.qty,
      name: l.product.name,
      unitPrice: l.unitPrice as Money,
      lineTotal: (l.qty * l.unitPrice) as Money,
      status: l.status as PosOrder["lines"][number]["status"],
      comment: l.comment,
      ...(optionNames && optionNames.length > 0
        ? { options: optionNames }
        : {}),
    };
  });
  return {
    id: raw.id,
    tableId: raw.tableId,
    ...(raw.table ? { tableNumber: raw.table.number } : {}),
    status: raw.status as PosOrder["status"],
    version: raw.version,
    covers: raw.covers,
    ...(raw.outlet === "SALLE" || raw.outlet === "BAR"
      ? { outlet: raw.outlet }
      : {}),
    ...(raw.customerId ? { customerId: raw.customerId } : {}),
    ...(raw.customer
      ? {
          customer: {
            id: raw.customer.id,
            customerNumber: raw.customer.customerNumber,
            firstName: raw.customer.firstName,
            lastName: raw.customer.lastName,
          },
        }
      : {}),
    ...(raw.companyId ? { companyId: raw.companyId } : {}),
    ...(raw.company?.legalName ? { companyName: raw.company.legalName } : {}),
    ...(raw.partyLabel ? { partyLabel: raw.partyLabel } : {}),
    billRequested: Boolean(raw.billRequestedAt),
    lines,
    totalTtc: orderLinesTotal(lines),
  };
}

export function CaisseShell({
  initialSession,
  tables,
  categories,
  products,
}: Props) {
  const [session, setSession] = useState(initialSession);
  const hubOrders = useLanCashierBridge(session !== null);
  const [hubPaidIds, setHubPaidIds] = useState<Set<string>>(() => new Set());
  const hubOrdersRef = useRef(hubOrders);
  useEffect(() => {
    hubOrdersRef.current = hubOrders;
  }, [hubOrders]);
  const [selectedTableId, setSelectedTableId] = useState<string | null>(null);
  const [order, setOrder] = useState<PosOrder | null>(null);
  const orderRef = useRef<PosOrder | null>(null);
  const [openingFloat, setOpeningFloat] = useState("50000");
  const [countedCash, setCountedCash] = useState("");
  const [closeOpen, setCloseOpen] = useState(false);
  const [categoryId, setCategoryId] = useState("");
  const [zoneId, setZoneId] = useState("");
  const [search, setSearch] = useState("");
  const [covers, setCovers] = useState(2);
  const [voidLineId, setVoidLineId] = useState<string | null>(null);
  const [ticketOpen, setTicketOpen] = useState(false);
  const [extrasOpen, setExtrasOpen] = useState(false);
  const [floorTab, setFloorTab] = useState<"queue" | "floor">("queue");
  const [workMode, setWorkMode] = useState<"catalog" | "pay">("catalog");
  const [pending, startTransition] = useTransition();
  const [voucherToken, setVoucherToken] = useState("");
  const [voucherScanOpen, setVoucherScanOpen] = useState(false);
  const [sellVouchersOpen, setSellVouchersOpen] = useState(false);
  const [pendingVoucherToken, setPendingVoucherToken] = useState<string | null>(
    null,
  );
  const [creditLimitWarning, setCreditLimitWarning] = useState(false);
  const [waitingOrders, setWaitingOrders] = useState<WaitingOrder[]>([]);
  const [pendingCollect, setPendingCollect] = useState<PendingCollect | null>(
    null,
  );
  const pendingCollectRef = useRef<PendingCollect | null>(null);
  useEffect(() => {
    orderRef.current = order;
  }, [order]);
  useEffect(() => {
    pendingCollectRef.current = pendingCollect;
  }, [pendingCollect]);
  const [lastTicketId, setLastTicketId] = useState<string | null>(null);
  const [printStatus, setPrintStatus] = useState<PrintAgentStatus>("unknown");
  const [printTokenOpen, setPrintTokenOpen] = useState(false);
  const [printTokenDraft, setPrintTokenDraft] = useState("");
  const [floorStatuses, setFloorStatuses] = useState<
    Record<string, FloorTableStatus>
  >(() =>
    Object.fromEntries(
      tables.map((t) => [
        t.id,
        t.status === "BILL_REQUESTED"
          ? "BILL_REQUESTED"
          : t.status === "OCCUPIED"
            ? "OCCUPIED"
            : "FREE",
      ]),
    ),
  );
  const [floorSummaries, setFloorSummaries] = useState<
    Record<
      string,
      {
        totalTtc: Money;
        covers: number;
        articleCount: number;
        partyCount: number;
      }
    >
  >({});
  const [partyPickerTableId, setPartyPickerTableId] = useState<string | null>(
    null,
  );
  const [partyChoices, setPartyChoices] = useState<PartyChoice[]>([]);
  const knownWaitingIdsRef = useRef<Set<string> | null>(null);
  const knownBillIdsRef = useRef<Set<string> | null>(null);
  const lastBillAlertAtRef = useRef<Map<string, number>>(new Map());
  const waitingOrdersRef = useRef<WaitingOrder[]>([]);
  const viewingOrderRef = useRef(order);
  const sessionIdRef = useRef(session?.id ?? null);

  useEffect(() => {
    viewingOrderRef.current = order;
  }, [order]);

  useEffect(() => {
    sessionIdRef.current = session?.id ?? null;
  }, [session?.id]);

  const refreshSessionTotals = useCallback(async () => {
    const id = sessionIdRef.current;
    if (!id) return;
    try {
      const result = await refreshCashSessionAction({ sessionId: id });
      if (isActionOk(result)) {
        setSession(result.session);
      }
    } catch {
      /* keep last known totals */
    }
  }, []);

  const refreshFloorStatuses = useCallback(async () => {
    try {
      const openOrders = await listOpenOrdersAction({});
      setFloorStatuses(
        deriveFloorStatuses(
          tables.map((t) => ({ id: t.id, status: t.status })),
          openOrders.map((o) => ({
            tableId: o.tableId,
            status: o.status,
            billRequested: Boolean(
              (o as { billRequestedAt?: Date | string | null }).billRequestedAt,
            ),
          })),
        ),
      );
      const perOrder = openOrders
        .filter((o) => o.tableId)
        .map((o) => {
          const activeLines = o.lines.filter((l) => l.status !== "VOIDED");
          return {
            tableId: o.tableId,
            covers: o.covers,
            totalTtc: activeLines.reduce(
              (sum, l) => sum + l.qty * l.unitPrice,
              0,
            ),
            articleCount: activeLines.reduce((n, l) => n + l.qty, 0),
          };
        });
      const summaries: Record<
        string,
        {
          totalTtc: Money;
          covers: number;
          articleCount: number;
          partyCount: number;
        }
      > = {};
      for (const t of tables) {
        const agg = aggregateFloorSummary(t.id, perOrder);
        if (agg) {
          summaries[t.id] = {
            totalTtc: agg.totalTtc as Money,
            covers: agg.covers,
            articleCount: agg.articleCount,
            partyCount: agg.partyCount,
          };
        }
      }
      const waiting: WaitingOrder[] = [];
      for (const o of openOrders) {
        if (!orderHasActiveLines(o.lines)) continue;
        const activeLines = o.lines.filter((l) => l.status !== "VOIDED");
        const totalTtc = activeLines.reduce(
          (sum, l) => sum + l.qty * l.unitPrice,
          0,
        ) as Money;
        const billRequested = Boolean(
          (o as { billRequestedAt?: Date | string | null }).billRequestedAt,
        );
        const partyLabel = effectivePartyLabel(
          (o as { partyLabel?: string | null }).partyLabel,
        );
        const waiterName = formatWaiterName(
          (
            o as {
              waiter?: {
                firstName: string | null;
                lastName: string | null;
              } | null;
            }
          ).waiter,
        );
        const tableTitle = o.tableId
          ? `T${o.table?.number ?? "?"}`
          : (o.barAccountName ?? fr.caisse.counter);
        waiting.push({
          id: o.id,
          tableTitle,
          partyLabel,
          totalTtc,
          status: o.status as PosOrder["status"],
          tableId: o.tableId,
          billRequested,
          covers: o.covers,
          sentAtIso: resolveOrderSentAt(o),
          ...(o.company?.legalName ? { companyName: o.company.legalName } : {}),
          ...(waiterName ? { waiterName } : {}),
        });
      }
      setFloorSummaries(summaries);

      const known = knownWaitingIdsRef.current;
      if (known && !viewingOrderRef.current) {
        const newcomers = waiting.filter(
          (w) => !known.has(w.id) && (w.status === "SENT" || w.billRequested),
        );
        if (newcomers.length > 0) {
          const label = newcomers
            .map((n) =>
              n.tableId ? `${n.tableTitle} · ${n.partyLabel}` : n.tableTitle,
            )
            .slice(0, 3)
            .join(", ");
          toast.message(
            newcomers.length === 1
              ? `${fr.caisse.openOrders} · ${label}`
              : `${fr.caisse.openOrders} · ${newcomers.length}`,
          );
          if (typeof navigator !== "undefined" && navigator.vibrate) {
            navigator.vibrate(30);
          }
        }
      }
      knownWaitingIdsRef.current = new Set(waiting.map((w) => w.id));

      const billNow = waiting.filter((w) => w.billRequested);
      const knownBills = knownBillIdsRef.current;
      const nowMs = Date.now();
      if (knownBills) {
        const freshBills = billNow.filter((w) => !knownBills.has(w.id));
        if (freshBills.length > 0) {
          playBillRequestedSound();
          if (typeof navigator !== "undefined" && navigator.vibrate) {
            navigator.vibrate([40, 60, 40, 60, 80]);
          }
          const label = freshBills
            .map((n) =>
              n.tableId ? `${n.tableTitle} · ${n.partyLabel}` : n.tableTitle,
            )
            .slice(0, 3)
            .join(", ");
          toast.warning(
            freshBills.length === 1
              ? `${fr.caisse.billAlert} · ${label}`
              : `${fr.caisse.billAlert} · ${freshBills.length}`,
          );
          for (const b of freshBills) {
            lastBillAlertAtRef.current.set(b.id, nowMs);
          }
        }
      }
      const billIdSet = new Set(billNow.map((w) => w.id));
      knownBillIdsRef.current = billIdSet;
      for (const id of lastBillAlertAtRef.current.keys()) {
        if (!billIdSet.has(id)) {
          lastBillAlertAtRef.current.delete(id);
        }
      }
      for (const b of billNow) {
        if (!lastBillAlertAtRef.current.has(b.id)) {
          lastBillAlertAtRef.current.set(b.id, nowMs);
        }
      }

      waitingOrdersRef.current = waiting;
      setWaitingOrders(waiting);
    } catch {
      /* keep last known */
    }
  }, [tables]);

  useEffect(() => {
    if (!session) return;
    const id = window.setTimeout(() => {
      void refreshFloorStatuses();
    }, 0);
    return () => {
      window.clearTimeout(id);
    };
  }, [session, refreshFloorStatuses]);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const token = await loadPrintAgentToken();
      if (!token || cancelled) {
        if (!cancelled) setPrintStatus(token ? "unknown" : "down");
        return;
      }
      const status = await probePrintAgent(token);
      if (!cancelled) setPrintStatus(status);
    })();
    return () => {
      cancelled = true;
    };
  }, [session?.id]);

  useEffect(() => {
    if (!session) return;

    const tick = () => {
      const nowMs = Date.now();
      const pending = waitingOrdersRef.current.filter((w) => w.billRequested);
      const due: WaitingOrder[] = [];
      for (const w of pending) {
        if (viewingOrderRef.current?.id === w.id) continue;
        const lastAlert = lastBillAlertAtRef.current.get(w.id);
        if (lastAlert == null) {
          lastBillAlertAtRef.current.set(w.id, nowMs);
          continue;
        }
        if (shouldRemindBillRequest({ lastAlertAtMs: lastAlert, nowMs })) {
          lastBillAlertAtRef.current.set(w.id, nowMs);
          due.push(w);
        }
      }
      if (due.length === 0) return;
      playBillRequestedSound();
      if (typeof navigator !== "undefined" && navigator.vibrate) {
        navigator.vibrate([40, 60, 40, 60, 80]);
      }
      const label = due
        .map((n) =>
          n.tableId ? `${n.tableTitle} · ${n.partyLabel}` : n.tableTitle,
        )
        .slice(0, 3)
        .join(", ");
      toast.warning(
        due.length === 1
          ? `${fr.caisse.billAlertRemind} · ${label}`
          : `${fr.caisse.billAlertRemind} · ${due.length}`,
      );
    };

    const remindTimer = setInterval(tick, 15_000);
    return () => {
      clearInterval(remindTimer);
    };
  }, [session?.id]);

  useEffect(() => {
    if (!session) return;

    let cancelled = false;
    let debounceTimer: ReturnType<typeof setTimeout> | null = null;

    function scheduleRefresh() {
      if (debounceTimer) clearTimeout(debounceTimer);
      debounceTimer = setTimeout(() => {
        if (!cancelled) {
          void refreshFloorStatuses();
          void refreshSessionTotals();
          const current = orderRef.current;
          if (current && pendingCollectRef.current === null) {
            void getCaisseOrderAction({ orderId: current.id }).then(
              (detail) => {
                if (!cancelled && isActionOk(detail)) {
                  setOrder(detail.order);
                }
              },
            );
          }
        }
      }, 250);
    }

    const source = new EventSource("/api/caisse/events");
    const eventTypes = [
      "order.updated",
      "table.updated",
      "bill.requested",
      "session.updated",
    ] as const;

    for (const type of eventTypes) {
      source.addEventListener(type, () => {
        scheduleRefresh();
      });
    }
    source.onmessage = () => {
      scheduleRefresh();
    };
    source.onerror = () => {
      /* browser reconnects EventSource automatically */
    };

    const poll = setInterval(() => {
      if (!cancelled) {
        void refreshFloorStatuses();
        void refreshSessionTotals();
      }
    }, 8_000);

    function onVisibility() {
      if (document.visibilityState === "visible" && !cancelled) {
        void refreshFloorStatuses();
        void refreshSessionTotals();
      }
    }
    document.addEventListener("visibilitychange", onVisibility);

    return () => {
      cancelled = true;
      if (debounceTimer) clearTimeout(debounceTimer);
      clearInterval(poll);
      document.removeEventListener("visibilitychange", onVisibility);
      source.close();
    };
  }, [session?.id, refreshFloorStatuses, refreshSessionTotals]);

  const zones = useMemo(() => {
    const seen = new Map<string, string>();
    for (const t of tables) {
      if (!seen.has(t.zoneId)) seen.set(t.zoneId, t.zoneName);
    }
    return [...seen.entries()].map(([id, name]) => ({ id, name }));
  }, [tables]);

  const gridTables: TableGridItem[] = useMemo(
    () =>
      tables
        .filter((t) => !zoneId || t.zoneId === zoneId)
        .map((t) => {
          const summary = floorSummaries[t.id];
          return {
            id: t.id,
            number: t.number,
            seats: t.seats,
            status: floorStatuses[t.id] ?? "FREE",
            zoneName: t.zoneName,
            ...(summary
              ? {
                  totalTtc: summary.totalTtc,
                  covers: summary.covers,
                  articleCount: summary.articleCount,
                  partyCount: summary.partyCount,
                }
              : {}),
          };
        }),
    [tables, floorStatuses, floorSummaries, zoneId],
  );

  const floorCounts = useMemo(() => {
    let free = 0;
    let busy = 0;
    let atCashier = 0;
    let billRequested = 0;
    for (const t of tables) {
      const status = floorStatuses[t.id] ?? "FREE";
      if (status === "FREE") free += 1;
      else if (status === "AT_CASHIER") atCashier += 1;
      else if (status === "BILL_REQUESTED") billRequested += 1;
      else busy += 1;
    }
    return { free, busy, atCashier, billRequested };
  }, [tables, floorStatuses]);

  /** Queue = only parties ready to cash (SENT / addition), not drafts. */
  const toCollectOrders = useMemo(() => {
    const server = waitingOrders.filter(
      (w) => (w.billRequested || w.status === "SENT") && !hubPaidIds.has(w.id),
    );
    const seen = new Set(server.map((w) => w.id));
    const extra = hubOrders
      .filter(
        (order) =>
          order.status === "SENT" &&
          !seen.has(order.id) &&
          !hubPaidIds.has(order.id),
      )
      .map((order) => ({
        id: order.id,
        tableId: order.tableId,
        tableTitle: order.tableId
          ? `T${order.tableNumber ?? "?"}`
          : fr.caisse.counter,
        partyLabel: order.partyLabel?.trim() || fr.lan.provisional,
        totalTtc: order.totalTtc,
        status: order.status,
        billRequested: false,
        covers: order.covers ?? 1,
        hub: true,
        ...(order.waiterName ? { waiterName: order.waiterName } : {}),
      }));
    return [...server, ...extra];
  }, [waitingOrders, hubOrders, hubPaidIds]);

  const waitingGroups = useMemo(
    () => groupWaitingByTable(toCollectOrders),
    [toCollectOrders],
  );

  const toCollectCount = toCollectOrders.length;

  const filteredProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return products.filter((p) => {
      if (categoryId && p.categoryId !== categoryId) return false;
      if (q && !p.name.toLowerCase().includes(q)) return false;
      return p.isAvailable;
    });
  }, [products, categoryId, search]);

  const buffetProducts = useMemo(
    () =>
      products
        .filter((p) => p.kind === "BUFFET" && p.isAvailable)
        .map((p) => ({
          id: p.id,
          name: p.name,
          priceTtc: p.priceTtc,
        })),
    [products],
  );

  const selectedTable = tables.find((t) => t.id === selectedTableId);
  const amountDue = order?.totalTtc ?? 0;
  const activeItemCount =
    order?.lines
      .filter((l) => l.status !== "VOIDED")
      .reduce((n, l) => n + l.qty, 0) ?? 0;
  const isCounter = Boolean(order && !order.tableId);

  function openCreatedOrder(
    created: {
      id: string;
      tableId: string | null;
      status: PosOrder["status"];
      version: number;
      covers: number;
      outlet?: string;
      partyLabel?: string | null;
      table?: { number: number } | null;
    },
    tableId: string,
  ) {
    setSelectedTableId(tableId);
    setCreditLimitWarning(false);
    setPendingVoucherToken(null);
    setWorkMode("catalog");
    setOrder({
      id: created.id,
      tableId: created.tableId,
      ...(created.table ? { tableNumber: created.table.number } : {}),
      status: created.status,
      version: created.version,
      covers: created.covers,
      ...(created.outlet === "SALLE" || created.outlet === "BAR"
        ? { outlet: created.outlet }
        : {}),
      totalTtc: 0,
      lines: [],
      ...(created.partyLabel ? { partyLabel: created.partyLabel } : {}),
    });
    setCovers(created.covers);
    setFloorStatuses((prev) => ({ ...prev, [tableId]: "OCCUPIED" }));
    setPartyPickerTableId(null);
    setPartyChoices([]);
  }

  function resumeParty(raw: Parameters<typeof mapServerOrder>[0]) {
    const mapped = mapServerOrder(raw);
    setSelectedTableId(mapped.tableId);
    setOrder(mapped);
    setCovers(mapped.covers ?? 2);
    setCreditLimitWarning(false);
    setPendingVoucherToken(null);
    setWorkMode(mapped.status === "SENT" ? "pay" : "catalog");
    setPartyPickerTableId(null);
    setPartyChoices([]);
    if (mapped.status === "SENT") {
      toast.message(fr.salle.orderResumed);
    }
  }

  function createPartyOnTable(tableId: string, partyCovers: number) {
    startTransition(async () => {
      try {
        const id = uuidv7();
        const created = await openOrderAction({
          id,
          tableId,
          outlet: "SALLE",
          covers: partyCovers,
        });
        openCreatedOrder(created, tableId);
      } catch {
        toast.error(fr.common.error);
        setSelectedTableId(null);
        setOrder(null);
        setPartyPickerTableId(null);
      }
    });
  }

  function selectTable(tableId: string) {
    const table = tables.find((t) => t.id === tableId);
    const defaultCovers = Math.min(Math.max(table?.seats ?? 2, 1), 12);
    setCovers(defaultCovers);
    setCreditLimitWarning(false);
    setPendingVoucherToken(null);

    startTransition(async () => {
      try {
        const openOrders = await listOpenOrdersAction({});
        const parties = openOrders.filter(
          (o) =>
            o.tableId === tableId &&
            (o.status === "OPEN" || o.status === "SENT"),
        );
        for (const empty of parties) {
          if (orderHasActiveLines(empty.lines)) continue;
          try {
            await discardEmptyPartyAction({
              orderId: empty.id,
              expectedVersion: empty.version,
            });
          } catch {
            /* a concurrent edit may have filled the party */
          }
        }
        const activeParties = parties.filter((o) =>
          orderHasActiveLines(o.lines),
        );
        if (activeParties.length === 0) {
          createPartyOnTable(tableId, defaultCovers);
          return;
        }
        // Un seul groupe : ouvrir directement (pas de feuille « Groupes »).
        if (activeParties.length === 1) {
          const only = activeParties[0];
          if (only) resumeParty(only);
          return;
        }
        setPartyPickerTableId(tableId);
        setPartyChoices(
          activeParties.map((o) => {
            const activeLines = o.lines.filter((l) => l.status !== "VOIDED");
            const totalTtc = activeLines.reduce(
              (sum, l) => sum + l.qty * l.unitPrice,
              0,
            ) as Money;
            return {
              id: o.id,
              partyLabel: effectivePartyLabel(
                (o as { partyLabel?: string | null }).partyLabel,
              ),
              covers: o.covers,
              totalTtc,
              status: o.status as PosOrder["status"],
              billRequested: Boolean(
                (o as { billRequestedAt?: Date | string | null })
                  .billRequestedAt,
              ),
            };
          }),
        );
      } catch {
        toast.error(fr.common.error);
      }
    });
  }

  function pickExistingParty(orderId: string) {
    startTransition(async () => {
      try {
        const openOrders = await listOpenOrdersAction({});
        const found = openOrders.find((o) => o.id === orderId);
        if (!found) {
          toast.error(fr.common.error);
          return;
        }
        resumeParty(found);
      } catch {
        toast.error(fr.common.error);
      }
    });
  }

  function createCounterSale() {
    startTransition(async () => {
      try {
        const id = uuidv7();
        const created = await openOrderAction({
          id,
          outlet: "BAR",
          covers: 1,
          barAccountName: fr.caisse.counter,
        });
        setSelectedTableId(null);
        setCovers(1);
        setCreditLimitWarning(false);
        setPendingVoucherToken(null);
        setWorkMode("catalog");
        setOrder({
          id: created.id,
          tableId: created.tableId,
          status: created.status,
          version: created.version,
          covers: created.covers,
          outlet: created.outlet ?? "BAR",
          totalTtc: 0,
          lines: [],
        });
        toast.success(fr.caisse.newCounterSale);
      } catch {
        toast.error(fr.common.error);
      }
    });
  }

  function backToFloor() {
    const current = order;
    if (current && !orderHasActiveLines(current.lines)) {
      void discardEmptyPartyAction({
        orderId: current.id,
        expectedVersion: current.version,
      }).catch(() => undefined);
    }
    setSelectedTableId(null);
    setOrder(null);
    setTicketOpen(false);
    setSearch("");
    setCategoryId("");
    setExtrasOpen(false);
    setWorkMode("catalog");
    setFloorTab("queue");
    setCreditLimitWarning(false);
    setPendingVoucherToken(null);
    setPartyPickerTableId(null);
    setPartyChoices([]);
    void refreshFloorStatuses();
  }

  async function resumeTableAfterPartyClosed(tableId: string | null) {
    setTicketOpen(false);
    if (!tableId) {
      backToFloor();
      return;
    }
    try {
      const openOrders = await listOpenOrdersAction({});
      const parties = openOrders.filter(
        (item) =>
          item.tableId === tableId &&
          (item.status === "OPEN" || item.status === "SENT") &&
          orderHasActiveLines(item.lines),
      );
      if (parties.length === 1 && parties[0]) {
        resumeParty(parties[0]);
        void refreshFloorStatuses();
        return;
      }
      if (parties.length > 1) {
        setOrder(null);
        setSelectedTableId(tableId);
        setPartyPickerTableId(tableId);
        setPartyChoices(
          parties.map((item) => {
            const activeLines = item.lines.filter((l) => l.status !== "VOIDED");
            const totalTtc = activeLines.reduce(
              (sum, l) => sum + l.qty * l.unitPrice,
              0,
            ) as Money;
            return {
              id: item.id,
              partyLabel: effectivePartyLabel(
                (item as { partyLabel?: string | null }).partyLabel,
              ),
              covers: item.covers,
              totalTtc,
              status: item.status as PosOrder["status"],
              billRequested: Boolean(
                (item as { billRequestedAt?: Date | string | null })
                  .billRequestedAt,
              ),
            };
          }),
        );
        void refreshFloorStatuses();
        return;
      }
    } catch {
      /* fall through to the floor */
    }
    backToFloor();
  }

  const FLOAT_PRESETS = [10_000, 25_000, 50_000, 100_000] as const;

  function addProduct(product: PosProduct) {
    if (!order) return;

    const existingDraft = order.lines.find(
      (l) =>
        l.status === "DRAFT" &&
        l.productId === product.id &&
        (!l.options || l.options.length === 0),
    );

    if (existingDraft) {
      changeQty(existingDraft.id, existingDraft.qty + 1);
      return;
    }

    startTransition(async () => {
      try {
        const line = await addOrderLineAction({
          orderId: order.id,
          productId: product.id,
          qty: 1,
          expectedVersion: order.version,
        });
        const lineTotal = line.qty * line.unitPrice;
        setOrder((prev) => {
          if (!prev) return prev;
          return {
            ...prev,
            version: prev.version + 1,
            totalTtc: (prev.totalTtc + lineTotal) as Money,
            lines: [
              ...prev.lines,
              {
                id: line.id,
                productId: product.id,
                qty: line.qty,
                name: product.name,
                unitPrice: line.unitPrice as Money,
                lineTotal: lineTotal as Money,
                status: "DRAFT",
              },
            ],
          };
        });
      } catch {
        toast.error(fr.common.error);
      }
    });
  }

  function changeQty(lineId: string, qty: number) {
    if (!order || pending) return;
    if (qty < 1) {
      removeDraft(lineId);
      return;
    }

    const previous = order;
    const optimistic: PosOrder = {
      ...order,
      version: order.version + 1,
      lines: order.lines.map((l) =>
        l.id === lineId
          ? {
              ...l,
              qty,
              lineTotal: (qty * l.unitPrice) as Money,
            }
          : l,
      ),
      totalTtc: 0,
    };
    optimistic.totalTtc = orderLinesTotal(optimistic.lines);
    setOrder(optimistic);

    startTransition(async () => {
      try {
        await updateLineQtyAction({
          orderId: previous.id,
          lineId,
          qty,
          expectedVersion: previous.version,
        });
      } catch {
        setOrder(previous);
        toast.error(fr.common.error);
      }
    });
  }

  function removeDraft(lineId: string) {
    if (!order || pending) return;
    const previous = order;
    const optimistic: PosOrder = {
      ...order,
      version: order.version + 1,
      lines: order.lines.filter((l) => l.id !== lineId),
      totalTtc: 0,
    };
    optimistic.totalTtc = orderLinesTotal(optimistic.lines);
    setOrder(optimistic);

    startTransition(async () => {
      try {
        const result = await removeDraftLineAction({
          orderId: previous.id,
          lineId,
          expectedVersion: previous.version,
        });
        if (result.closed || !orderHasActiveLines(optimistic.lines)) {
          await resumeTableAfterPartyClosed(previous.tableId);
        }
      } catch {
        setOrder(previous);
        toast.error(fr.common.error);
      }
    });
  }

  function openHubOrder(hub: PosOrder) {
    setOrder(hub);
    setSelectedTableId(hub.tableId);
    setCovers(hub.covers ?? 1);
    setCreditLimitWarning(false);
    setPendingVoucherToken(null);
    setExtrasOpen(false);
    setWorkMode("pay");
    toast.message(fr.lan.provisional);
  }

  function recallOrder(orderId: string, preferPay = true, fromHub = false) {
    if (fromHub) {
      const hub = hubOrdersRef.current.find((item) => item.id === orderId);
      if (hub) {
        openHubOrder(hub);
        return;
      }
    }
    startTransition(async () => {
      try {
        const detail = await getCaisseOrderAction({ orderId });
        if (!isActionOk(detail)) {
          const hub = hubOrdersRef.current.find((item) => item.id === orderId);
          if (hub) {
            openHubOrder(hub);
            return;
          }
          toast.error(fr.common.error);
          return;
        }
        const next = detail.order;
        setOrder(next);
        setSelectedTableId(next.tableId);
        setCovers(next.covers ?? 1);
        setCreditLimitWarning(false);
        setPendingVoucherToken(null);
        setExtrasOpen(Boolean(next.companyId));
        setWorkMode(
          preferPay && (next.status === "SENT" || next.totalTtc > 0)
            ? "pay"
            : "catalog",
        );
        toast.message(fr.salle.orderResumed);
      } catch (error) {
        const hub = hubOrdersRef.current.find((item) => item.id === orderId);
        if (hub && isNetworkFailure(error)) {
          openHubOrder(hub);
          return;
        }
        toast.error(fr.common.error);
      }
    });
  }

  function requestCollect(drafts: PaymentDraft[]) {
    if (!order || !session) return;
    if (drafts.length === 0 && amountDue !== 0) return;
    const paid = drafts.reduce((sum, d) => sum + d.amount, 0);
    if (paid < amountDue) {
      toast.error(fr.caisse.insufficientCash);
      return;
    }
    if (paid !== amountDue) {
      toast.error(fr.caisse.paymentErrors.PAYMENT_MISMATCH);
      return;
    }
    setPendingCollect({ drafts, mode: "pay" });
  }

  function requestPutOnAccount() {
    if (!order || !session) return;
    if (!order.companyId) {
      setExtrasOpen(true);
      toast.message(fr.caisse.attachCompanyFirst);
      return;
    }
    if (amountDue <= 0) return;
    setPendingCollect({
      drafts: [{ method: "COMPANY_ACCOUNT", amount: amountDue }],
      mode: "account",
    });
  }

  function paymentErrorMessage(error: unknown): string {
    const code =
      error instanceof Error
        ? error.message
        : typeof error === "string"
          ? error
          : "";
    const known = fr.caisse.paymentErrors;
    if (code in known) {
      return known[code as keyof typeof known];
    }
    return fr.common.error;
  }

  function executeCollect(drafts: PaymentDraft[]) {
    if (!order || !session) return;
    const needsRef = drafts.some(
      (d) =>
        (d.method === "ORANGE_MONEY" ||
          d.method === "MTN_MOMO" ||
          d.method === "CARD") &&
        !d.reference?.trim(),
    );
    if (needsRef) {
      toast.error(fr.caisse.referenceRequired);
      setPendingCollect(null);
      return;
    }
    const snapshot = order;
    const cashSessionId = session.id;
    const cashOnly =
      drafts.length > 0 &&
      drafts.every((d) => d.method === "CASH") &&
      !pendingVoucherToken;
    const amount = drafts.reduce((sum, draft) => sum + draft.amount, 0);

    async function collectOnHub() {
      try {
        const paid = await payHubCash({
          orderId: snapshot.id,
          cashSessionId,
          amount,
          idempotencyKey: uuidv7(),
        });
        setHubPaidIds((prev) => new Set(prev).add(snapshot.id));
        toast.success(paid.printed ? fr.lan.paidOffline : fr.lan.printFailed);
      } catch (error) {
        if (error instanceof LanHubError && error.reason === "ALREADY_PAID") {
          setHubPaidIds((prev) => new Set(prev).add(snapshot.id));
          toast.success(fr.lan.paidOffline);
        } else {
          throw error;
        }
      }
      setPendingVoucherToken(null);
      setPendingCollect(null);
      backToFloor();
    }

    startTransition(async () => {
      if (snapshot.hub) {
        if (!cashOnly) {
          toast.error(fr.lan.cashOnly);
          return;
        }
        try {
          await collectOnHub();
        } catch (error) {
          toast.error(
            error instanceof LanHubError && error.reason === "NOT_CONFIGURED"
              ? fr.lan.notConfigured
              : fr.lan.hubUnreachable,
          );
        }
        return;
      }
      try {
        let version = order.version;
        const hasDraft = order.lines.some((l) => l.status === "DRAFT");
        if (order.status === "OPEN" || hasDraft) {
          await sendOrderAction({
            orderId: order.id,
            expectedVersion: version,
          });
          version += 1;
        }
        const payments: Array<{
          method:
            | "CASH"
            | "CARD"
            | "ORANGE_MONEY"
            | "MTN_MOMO"
            | "VOUCHER"
            | "COMPANY_ACCOUNT";
          amount: number;
          idempotencyKey: string;
          reference?: string;
          voucherPublicToken?: string;
        }> = drafts.map((d) => ({
          method: d.method,
          amount: d.amount,
          idempotencyKey: uuidv7(),
          ...(d.reference ? { reference: d.reference } : {}),
        }));
        if (pendingVoucherToken) {
          payments.push({
            method: "VOUCHER",
            amount: 0,
            idempotencyKey: uuidv7(),
            voucherPublicToken: pendingVoucherToken,
          });
        }
        const result = await collectPaymentsAction({
          orderId: order.id,
          cashSessionId: session.id,
          payments,
        });
        if (!result.ok) {
          toast.error(paymentErrorMessage(result.reason));
          return;
        }
        setLastTicketId(result.ticketId);
        toast.success(
          drafts.some((d) => d.method === "COMPANY_ACCOUNT")
            ? fr.caisse.putOnAccount
            : "Encaissement OK",
        );
        const printResult = await dispatchPrint(result.print);
        if (printResult === "printed") {
          toast.success(fr.caisse.printOk);
          setPrintStatus("ok");
        } else if (printResult === "printed_browser") {
          toast.success(fr.caisse.printBrowserOk);
          setPrintStatus("down");
        } else if (printResult === "agent_down") {
          toast.error(fr.caisse.printAgentDown);
          setPrintStatus("down");
        }
        setPendingVoucherToken(null);
        setPendingCollect(null);
        void refreshSessionTotals();
        backToFloor();
      } catch (error) {
        if (isNetworkFailure(error) && cashOnly) {
          try {
            await collectOnHub();
          } catch (hubError) {
            toast.error(
              hubError instanceof LanHubError &&
                hubError.reason === "NOT_CONFIGURED"
                ? fr.lan.notConfigured
                : fr.lan.hubUnreachable,
            );
          }
          return;
        }
        if (isNetworkFailure(error)) {
          toast.error(fr.lan.cashOnly);
          return;
        }
        toast.error(paymentErrorMessage(error));
      }
    });
  }

  function reprintLastTicket() {
    if (!lastTicketId) return;
    startTransition(async () => {
      try {
        const instruction = await reprintTicketAction({
          ticketId: lastTicketId,
        });
        const printResult = await dispatchPrint(instruction);
        if (printResult === "printed") {
          toast.success(fr.caisse.printOk);
          setPrintStatus("ok");
        } else if (printResult === "printed_browser") {
          toast.success(fr.caisse.printBrowserOk);
          setPrintStatus("down");
        } else if (printResult === "agent_down") {
          toast.error(fr.caisse.printAgentDown);
          setPrintStatus("down");
        }
      } catch {
        toast.error(fr.common.error);
      }
    });
  }

  function printAddition() {
    if (!order || amountDue <= 0) return;
    startTransition(async () => {
      try {
        const instruction = await printAdditionAction({ orderId: order.id });
        const printResult = await dispatchPrint(instruction);
        if (printResult === "printed") {
          toast.success(fr.caisse.printAdditionOk);
          setPrintStatus("ok");
        } else if (printResult === "printed_browser") {
          toast.success(fr.caisse.printBrowserOk);
          setPrintStatus("down");
        } else if (printResult === "agent_down") {
          toast.error(fr.caisse.printAgentDown);
          setPrintStatus("down");
        }
      } catch {
        toast.error(fr.common.error);
      }
    });
  }

  const confirmAmount = pendingCollect
    ? pendingCollect.drafts.reduce((s, d) => s + d.amount, 0)
    : 0;

  async function applyCaisseVoucher(
    raw: string,
  ): Promise<{ ok: boolean; message?: string }> {
    if (order == null) {
      return { ok: false, message: fr.caisse.voucherInvalid };
    }
    const publicToken = raw.trim();
    if (publicToken.length < 6) {
      toast.error(fr.caisse.voucherInvalid);
      return { ok: false, message: fr.caisse.voucherInvalid };
    }
    try {
      const applied = await applyVoucherToOrderAction({
        orderId: order.id,
        publicToken,
        expectedVersion: order.version,
      });
      if (!applied.ok) {
        toast.error(fr.caisse.voucherInvalid);
        return { ok: false, message: fr.caisse.voucherInvalid };
      }
      setPendingVoucherToken(applied.voucherPublicToken);
      setVoucherToken("");
      toast.success(fr.caisse.voucherApplied);
      const detail = await getCaisseOrderAction({ orderId: order.id });
      if (isActionOk(detail)) {
        setOrder(detail.order);
      } else {
        setOrder((prev) =>
          prev ? { ...prev, version: prev.version + 1 } : prev,
        );
      }
      return { ok: true };
    } catch {
      toast.error(fr.caisse.voucherInvalid);
      return { ok: false, message: fr.caisse.voucherInvalid };
    }
  }

  const paymentPanel = order ? (
    <div className="flex min-h-0 flex-col gap-3 overflow-y-auto">
      <OrderCustomerBar
        orderId={order.id}
        expectedVersion={order.version}
        customer={order.customer}
        disabled={pending || pendingCollect !== null}
        onAttached={(customer, nextVersion) => {
          setOrder((prev) =>
            prev
              ? {
                  ...prev,
                  version: nextVersion,
                  customerId: customer.id,
                  customer,
                }
              : prev,
          );
        }}
        onDetached={(nextVersion) => {
          setOrder((prev) =>
            prev
              ? {
                  ...prev,
                  version: nextVersion,
                  customerId: null,
                  customer: null,
                }
              : prev,
          );
        }}
      />
      <PaymentPad
        amountDue={amountDue}
        allowCompanyAccount={Boolean(order.companyId)}
        creditLimitWarning={creditLimitWarning}
        disabled={pending || pendingCollect !== null || activeItemCount === 0}
        onCollect={requestCollect}
        className="shrink-0"
      />
      <Button
        type="button"
        variant="outline"
        className="h-12 w-full shrink-0 text-base"
        disabled={
          pending ||
          amountDue <= 0 ||
          pendingCollect !== null ||
          (order.status !== "OPEN" && order.status !== "SENT")
        }
        onClick={printAddition}
      >
        {fr.caisse.printAddition}
      </Button>
      <Button
        type="button"
        variant="secondary"
        className="h-12 w-full shrink-0 text-base"
        disabled={pending || amountDue <= 0 || pendingCollect !== null}
        onClick={requestPutOnAccount}
      >
        {fr.caisse.putOnAccount}
        {order.companyName ? (
          <span className="text-muted-foreground ml-1 truncate text-xs font-normal">
            · {order.companyName}
          </span>
        ) : null}
      </Button>
      <div className="border-border rounded-xl border">
        <button
          type="button"
          className="hover:bg-muted/50 flex w-full items-center justify-between gap-2 px-3 py-3 text-left text-sm font-medium transition-colors"
          onClick={() => setExtrasOpen((v) => !v)}
          aria-expanded={extrasOpen}
        >
          <span>{fr.caisse.extras}</span>
          {extrasOpen ? (
            <ChevronUp className="size-4 shrink-0 opacity-60" />
          ) : (
            <ChevronDown className="size-4 shrink-0 opacity-60" />
          )}
        </button>
        {extrasOpen ? (
          <div className="border-border space-y-3 border-t p-3">
            <CompanyIdentify
              orderId={order.id}
              expectedVersion={order.version}
              amountDue={amountDue}
              onAttached={(company) => {
                toast.success(company.legalName);
                setOrder((prev) =>
                  prev
                    ? {
                        ...prev,
                        version: prev.version + 1,
                        companyId: company.id,
                        companyName: company.legalName,
                      }
                    : prev,
                );
              }}
              onCreditWarning={(exceeded) => setCreditLimitWarning(exceeded)}
            />
            <Button
              type="button"
              variant="secondary"
              className="h-11 w-full gap-2"
              onClick={() => {
                setSellVouchersOpen(true);
              }}
            >
              <Ticket className="size-4" />
              {fr.caisse.voucherSell}
            </Button>
            <form
              className="flex flex-col gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                startTransition(async () => {
                  await applyCaisseVoucher(voucherToken);
                });
              }}
            >
              <div className="flex gap-2">
                <Input
                  className="h-11 min-w-0 flex-1"
                  placeholder={fr.caisse.voucherApplyPlaceholder}
                  value={voucherToken}
                  onChange={(e) => setVoucherToken(e.target.value)}
                />
                <Button
                  type="button"
                  variant="outline"
                  className="h-11 shrink-0 gap-1.5"
                  disabled={pending}
                  onClick={() => {
                    setVoucherScanOpen(true);
                  }}
                >
                  <ScanLine className="size-4" aria-hidden />
                  QR
                </Button>
              </div>
              <Button
                type="submit"
                variant="outline"
                className="h-11"
                disabled={pending}
              >
                {fr.caisse.voucherApply}
              </Button>
            </form>
            {voucherScanOpen ? (
              <QrScanner
                title={fr.caisse.voucherScan}
                hint={fr.scanner.hintVoucher}
                manualPlaceholder={fr.caisse.voucherApplyPlaceholder}
                onClose={() => {
                  setVoucherScanOpen(false);
                }}
                onScan={(token) => applyCaisseVoucher(token)}
              />
            ) : null}
          </div>
        ) : null}
      </div>
    </div>
  ) : null;

  const sellVouchersDialog = session ? (
    <SellVouchersDialog
      open={sellVouchersOpen}
      onOpenChange={setSellVouchersOpen}
      cashSessionId={session.id}
      buffetProducts={buffetProducts}
      onCompleted={() => {
        void refreshSessionTotals();
      }}
    />
  ) : null;

  if (!session) {
    return (
      <main className="bg-muted/30 flex min-h-dvh flex-col items-center justify-center gap-6 p-6">
        <OfflineRuntime pathLabel={fr.caisse.title} />
        <div className="border-border bg-card w-full max-w-md space-y-5 rounded-2xl border p-6 shadow-sm">
          <div className="space-y-1">
            <p className="text-muted-foreground text-sm">{fr.caisse.title}</p>
            <h1 className="text-2xl font-semibold tracking-tight">
              {fr.caisse.openSession}
            </h1>
          </div>
          <div className="space-y-2">
            <Label htmlFor="float">{fr.caisse.openingFloat}</Label>
            <Input
              id="float"
              inputMode="numeric"
              value={openingFloat}
              onChange={(e) => setOpeningFloat(e.target.value)}
              className="h-12 text-lg tabular-nums"
            />
            <p className="text-muted-foreground text-xs">
              {fr.caisse.floatPresets}
            </p>
            <div className="grid grid-cols-4 gap-2">
              {FLOAT_PRESETS.map((amount) => (
                <Button
                  key={amount}
                  type="button"
                  variant={
                    openingFloat === String(amount) ? "default" : "secondary"
                  }
                  className="h-11 tabular-nums"
                  onClick={() => setOpeningFloat(String(amount))}
                >
                  {amount / 1000}k
                </Button>
              ))}
            </div>
          </div>
          <Button
            className="h-14 w-full text-base"
            disabled={pending}
            onClick={() => {
              startTransition(async () => {
                const created = await openCashSessionAction({
                  openingFloat: Number.parseInt(openingFloat, 10) || 0,
                });
                if (!isActionOk(created)) {
                  toast.error(fr.common.error);
                  return;
                }
                setSession(created.session);
              });
            }}
          >
            {fr.caisse.openSession}
          </Button>
        </div>
      </main>
    );
  }

  if (!order) {
    return (
      <main className="bg-muted/20 flex h-dvh flex-col gap-2 p-2 pb-[env(safe-area-inset-bottom)] sm:p-3">
        <header className="border-border bg-card flex flex-wrap items-center gap-x-4 gap-y-2 rounded-xl border px-3 py-2 shadow-sm">
          <div className="flex min-w-0 items-center gap-2">
            <h1 className="text-lg font-semibold tracking-tight">
              {fr.caisse.title}
            </h1>
            <OfflineRuntime pathLabel={fr.caisse.title} showInstall={false} />
          </div>
          <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1 text-sm">
            <p>
              <span className="text-muted-foreground">
                {fr.caisse.totalCollected}
              </span>{" "}
              <span className="font-semibold tabular-nums">
                {formatMoney(session.totalCollected)}
              </span>
            </p>
            <p>
              <span className="text-muted-foreground">
                {fr.caisse.cashBalance}
              </span>{" "}
              <span className="font-semibold tabular-nums">
                {formatMoney(session.cashBalance)}
              </span>
            </p>
          </div>
          <div className="ml-auto flex flex-wrap items-center gap-2">
            <LanHubSettings mode="caisse" />
            <button
              type="button"
              className={cn(
                "h-9 rounded-md px-2 text-xs tabular-nums",
                printStatus === "ok" && "bg-emerald-500/15 text-emerald-700",
                printStatus === "down" && "bg-muted text-muted-foreground",
                printStatus === "unknown" && "bg-muted text-muted-foreground",
              )}
              title={
                printStatus === "ok"
                  ? fr.caisse.printAgentOk
                  : printStatus === "down"
                    ? fr.caisse.printBrowserReady
                    : fr.caisse.printAgentUnknown
              }
              onClick={() => setPrintTokenOpen(true)}
            >
              {printStatus === "ok"
                ? fr.caisse.printAgentOk
                : printStatus === "down"
                  ? fr.caisse.printBrowserReady
                  : fr.caisse.printAgentUnknown}
            </button>
            {lastTicketId ? (
              <Button
                type="button"
                variant="outline"
                className="h-9"
                disabled={pending}
                onClick={reprintLastTicket}
              >
                {fr.caisse.reprint}
              </Button>
            ) : null}
            <Button
              type="button"
              variant="secondary"
              className="h-9 gap-2"
              disabled={pending}
              onClick={() => {
                setSellVouchersOpen(true);
              }}
            >
              <Ticket className="size-4" />
              {fr.caisse.voucherSell}
            </Button>
            <Button
              type="button"
              className="h-9 gap-2"
              disabled={pending}
              onClick={createCounterSale}
            >
              <Store className="size-4" />
              {fr.caisse.counter}
            </Button>
            <Button
              type="button"
              variant="outline"
              className="h-9"
              onClick={() => setCloseOpen(true)}
            >
              {fr.caisse.closeSession}
            </Button>
          </div>
        </header>

        <div
          role="tablist"
          aria-label={fr.caisse.title}
          className="bg-card border-border grid grid-cols-2 gap-1 rounded-xl border p-1 shadow-sm"
        >
          <button
            type="button"
            role="tab"
            aria-selected={floorTab === "queue"}
            className={cn(
              "relative h-10 rounded-lg text-sm font-semibold transition-colors",
              floorTab === "queue"
                ? "bg-primary text-primary-foreground"
                : "text-muted-foreground hover:text-foreground",
            )}
            onClick={() => setFloorTab("queue")}
          >
            {fr.caisse.tabQueue}
            {toCollectCount > 0 ? (
              <span
                className={cn(
                  "ml-2 inline-flex min-w-6 items-center justify-center rounded-full px-1.5 text-xs tabular-nums",
                  floorTab === "queue"
                    ? "bg-primary-foreground/20"
                    : "bg-accent/30 text-foreground",
                )}
              >
                {toCollectCount}
              </span>
            ) : null}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={floorTab === "floor"}
            className={cn(
              "h-10 rounded-lg text-sm font-semibold transition-colors",
              floorTab === "floor"
                ? "bg-primary text-primary-foreground"
                : "text-muted-foreground hover:text-foreground",
            )}
            onClick={() => setFloorTab("floor")}
          >
            {fr.caisse.tabFloor}
          </button>
        </div>

        {floorTab === "queue" ? (
          <section className="border-border bg-card flex min-h-0 flex-1 flex-col rounded-xl border shadow-sm">
            <ScrollArea className="min-h-0 flex-1">
              {toCollectCount === 0 ? (
                <div className="flex flex-col items-center justify-center gap-4 px-6 py-20 text-center">
                  <p className="text-muted-foreground text-sm">
                    {fr.caisse.noOpenOrders}
                  </p>
                  <Button
                    type="button"
                    variant="outline"
                    className="h-11"
                    onClick={() => setFloorTab("floor")}
                  >
                    {fr.caisse.tabFloor}
                  </Button>
                </div>
              ) : (
                <ul className="grid gap-2 p-2 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
                  {waitingGroups.map((group) => {
                    const multi = group.parties.length > 1;
                    const sole = group.parties[0];

                    if (!multi && sole) {
                      return (
                        <li key={group.key}>
                          <button
                            type="button"
                            disabled={pending}
                            onClick={() =>
                              recallOrder(sole.id, true, sole.hub === true)
                            }
                            className={cn(
                              "border-border hover:bg-muted/40 flex w-full items-center gap-3 rounded-xl border px-3 py-2.5 text-left transition-colors",
                              "focus-visible:ring-ring focus-visible:ring-2 focus-visible:outline-none",
                              sole.billRequested &&
                                "border-accent bg-accent/10 ring-accent/40 ring-1 motion-safe:animate-pulse",
                              sole.status === "SENT" &&
                                !sole.billRequested &&
                                "border-accent/50 bg-accent/5",
                            )}
                          >
                            <div className="min-w-0 flex-1">
                              <div className="flex items-baseline justify-between gap-2">
                                <p className="truncate text-lg font-semibold leading-tight">
                                  {group.tableTitle}
                                </p>
                                <MoneyDisplay
                                  amount={sole.totalTtc as Money}
                                  size="sm"
                                  className="shrink-0"
                                />
                              </div>
                              <p className="text-muted-foreground mt-0.5 truncate text-xs leading-snug">
                                {waitingPartyMeta(sole)}
                              </p>
                            </div>
                            <span className="bg-primary text-primary-foreground inline-flex h-12 min-w-24 shrink-0 items-center justify-center rounded-lg px-3 text-sm font-semibold">
                              {waitingActionLabel(sole)}
                            </span>
                          </button>
                        </li>
                      );
                    }

                    return (
                      <li
                        key={group.key}
                        className={cn(
                          "border-border flex flex-col rounded-xl border",
                          group.billRequested &&
                            "border-accent bg-accent/10 ring-accent/40 ring-1 motion-safe:animate-pulse",
                          group.hasSent &&
                            !group.billRequested &&
                            "border-accent/50 bg-accent/5",
                        )}
                      >
                        <div className="flex items-baseline justify-between gap-2 px-3 pt-2.5 pb-1.5">
                          <div className="min-w-0">
                            <p className="truncate text-lg font-semibold leading-tight">
                              {group.tableTitle}
                            </p>
                            <p className="text-muted-foreground truncate text-xs leading-snug">
                              {fr.caisse.partiesInCard.replace(
                                "{n}",
                                String(group.parties.length),
                              )}
                              {group.covers > 0
                                ? ` · ${fr.salle.coversShort.replace("{n}", String(group.covers))}`
                                : ""}
                              {group.billRequested
                                ? ` · ${fr.salle.billRequested}`
                                : group.hasSent
                                  ? ` · ${fr.salle.atCashier}`
                                  : ` · ${fr.salle.orderInProgress}`}
                            </p>
                          </div>
                          <div className="shrink-0 text-right">
                            <p className="text-muted-foreground text-[10px] leading-none uppercase tracking-wide">
                              {fr.caisse.tableTotal}
                            </p>
                            <MoneyDisplay
                              amount={group.totalTtc as Money}
                              size="sm"
                            />
                          </div>
                        </div>

                        <ul className="divide-border divide-y border-t border-border/70">
                          {group.parties.map((w) => (
                            <li key={w.id}>
                              <button
                                type="button"
                                disabled={pending}
                                onClick={() =>
                                  recallOrder(w.id, true, w.hub === true)
                                }
                                className={cn(
                                  "hover:bg-muted/50 flex w-full items-center gap-2 px-3 py-2 text-left transition-colors",
                                  "focus-visible:ring-ring focus-visible:ring-2 focus-visible:outline-none",
                                )}
                              >
                                <div className="min-w-0 flex-1">
                                  <div className="flex items-baseline justify-between gap-2">
                                    <p className="truncate text-sm font-semibold leading-tight">
                                      {w.partyLabel}
                                    </p>
                                    <MoneyDisplay
                                      amount={w.totalTtc as Money}
                                      size="sm"
                                      className="shrink-0"
                                    />
                                  </div>
                                  <p className="text-muted-foreground mt-0.5 truncate text-[11px] leading-snug">
                                    {waitingPartyMeta(w)}
                                  </p>
                                </div>
                                <span className="bg-primary text-primary-foreground inline-flex h-11 min-w-20 shrink-0 items-center justify-center rounded-lg px-2.5 text-xs font-semibold">
                                  {waitingActionLabel(w)}
                                </span>
                              </button>
                            </li>
                          ))}
                        </ul>
                      </li>
                    );
                  })}
                </ul>
              )}
            </ScrollArea>
          </section>
        ) : (
          <section className="border-border bg-card flex min-h-0 flex-1 flex-col gap-2 rounded-xl border p-2 shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-2 px-1">
              <h2 className="text-base font-medium">{fr.salle.floorPlan}</h2>
              <div className="text-muted-foreground flex flex-wrap gap-3 text-xs">
                <span className="inline-flex items-center gap-1.5">
                  <span className="bg-muted size-2.5 rounded-full border" />
                  {fr.salle.free} {floorCounts.free}
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="bg-primary size-2.5 rounded-full" />
                  {fr.salle.orderInProgress} {floorCounts.busy}
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="bg-accent size-2.5 rounded-full" />
                  {fr.salle.invoiceAtCashier} {floorCounts.atCashier}
                </span>
              </div>
            </div>

            {zones.length > 1 ? (
              <div
                role="tablist"
                aria-label={fr.catalog.zones}
                className="flex gap-2 overflow-x-auto pb-1"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={zoneId === ""}
                  className={cn(
                    "h-10 shrink-0 rounded-full px-4 text-sm font-medium whitespace-nowrap transition-colors",
                    zoneId === ""
                      ? "bg-secondary text-secondary-foreground"
                      : "bg-muted text-muted-foreground hover:text-foreground",
                  )}
                  onClick={() => setZoneId("")}
                >
                  {fr.salle.allZones}
                </button>
                {zones.map((z) => (
                  <button
                    key={z.id}
                    type="button"
                    role="tab"
                    aria-selected={zoneId === z.id}
                    className={cn(
                      "h-10 shrink-0 rounded-full px-4 text-sm font-medium whitespace-nowrap transition-colors",
                      zoneId === z.id
                        ? "bg-secondary text-secondary-foreground"
                        : "bg-muted text-muted-foreground hover:text-foreground",
                    )}
                    onClick={() => setZoneId(z.id)}
                  >
                    {z.name}
                  </button>
                ))}
              </div>
            ) : null}

            <div className="min-h-0 flex-1 overflow-auto">
              {gridTables.length === 0 ? (
                <p className="text-muted-foreground py-16 text-center text-sm">
                  {fr.salle.noTables}
                </p>
              ) : (
                <TableGrid tables={gridTables} onSelect={selectTable} />
              )}
            </div>
          </section>
        )}

        {pending ? (
          <p
            className="text-muted-foreground text-center text-sm"
            aria-live="polite"
          >
            …
          </p>
        ) : null}

        <Sheet
          open={partyPickerTableId !== null}
          onOpenChange={(open) => {
            if (!open) {
              setPartyPickerTableId(null);
              setPartyChoices([]);
            }
          }}
        >
          <SheetContent
            side="bottom"
            className="flex max-h-[min(80dvh,100svh)] flex-col gap-3 px-4 pt-4 pb-[max(1rem,env(safe-area-inset-bottom))]"
          >
            <SheetHeader className="shrink-0 space-y-1 p-0 text-left">
              <SheetTitle>
                {fr.salle.partiesOnTable}
                {partyPickerTableId
                  ? ` · T${tables.find((t) => t.id === partyPickerTableId)?.number ?? "?"}`
                  : ""}
              </SheetTitle>
              <SheetDescription>{fr.salle.partiesOnTableHint}</SheetDescription>
            </SheetHeader>
            <ul className="min-h-0 space-y-2 overflow-y-auto">
              {partyChoices.map((p) => (
                <li key={p.id}>
                  <button
                    type="button"
                    disabled={pending}
                    className="border-border hover:bg-muted/50 flex w-full items-center justify-between gap-3 rounded-xl border p-4 text-left transition-colors"
                    onClick={() => pickExistingParty(p.id)}
                  >
                    <div className="min-w-0">
                      <p className="font-semibold">{p.partyLabel}</p>
                      <p className="text-muted-foreground text-xs">
                        {p.billRequested
                          ? fr.salle.billRequested
                          : p.status === "SENT"
                            ? fr.salle.atCashier
                            : fr.salle.orderInProgress}
                        {" · "}
                        {fr.salle.partyCovers.replace("{n}", String(p.covers))}
                      </p>
                    </div>
                    <MoneyDisplay amount={p.totalTtc} size="sm" />
                  </button>
                </li>
              ))}
            </ul>
            <Button
              type="button"
              variant="outline"
              className="h-12 w-full shrink-0"
              disabled={pending || !partyPickerTableId}
              onClick={() => {
                if (!partyPickerTableId) return;
                const table = tables.find((t) => t.id === partyPickerTableId);
                createPartyOnTable(
                  partyPickerTableId,
                  Math.min(2, table?.seats ?? 2),
                );
              }}
            >
              {fr.salle.newParty}
            </Button>
          </SheetContent>
        </Sheet>

        <Dialog open={printTokenOpen} onOpenChange={setPrintTokenOpen}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>{fr.caisse.printTokenTitle}</DialogTitle>
              <DialogDescription>{fr.devices.printTokenHint}</DialogDescription>
            </DialogHeader>
            <Input
              value={printTokenDraft}
              onChange={(e) => setPrintTokenDraft(e.target.value)}
              className="font-mono text-sm"
              autoComplete="off"
            />
            <DialogFooter>
              <Button
                className="h-12"
                disabled={printTokenDraft.trim().length < 8 || pending}
                onClick={() => {
                  startTransition(async () => {
                    const token = printTokenDraft.trim();
                    await storePrintAgentToken(token);
                    const probed = await probePrintAgentDetailed(token);
                    setPrintStatus(probed.status);
                    setPrintTokenOpen(false);
                    setPrintTokenDraft("");
                    if (probed.status === "ok") {
                      toast.success(fr.caisse.printTokenSaved);
                    } else {
                      toast.message(fr.caisse.printBrowserReady);
                    }
                  });
                }}
              >
                {fr.caisse.printTokenSave}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        <Dialog open={closeOpen} onOpenChange={setCloseOpen}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>{fr.caisse.closeSession}</DialogTitle>
            </DialogHeader>
            <Label htmlFor="counted">{fr.caisse.countedCash}</Label>
            <Input
              id="counted"
              inputMode="numeric"
              value={countedCash}
              onChange={(e) => setCountedCash(e.target.value)}
              className="h-12 text-lg tabular-nums"
            />
            <DialogFooter>
              <Button
                className="h-12"
                disabled={pending}
                onClick={() => {
                  startTransition(async () => {
                    const closed = await closeCashSessionAction({
                      sessionId: session.id,
                      countedCash: Number.parseInt(countedCash, 10) || 0,
                    });
                    if (!closed.ok) {
                      const reason = "reason" in closed ? closed.reason : "";
                      const mapped =
                        reason in fr.caisse.closeErrors
                          ? fr.caisse.closeErrors[
                              reason as keyof typeof fr.caisse.closeErrors
                            ]
                          : fr.common.error;
                      toast.error(mapped);
                      if (reason === "ALREADY_CLOSED") {
                        setSession(null);
                        setCloseOpen(false);
                      }
                      return;
                    }
                    setSession(null);
                    setCloseOpen(false);
                    toast.success(fr.caisse.reportZ);
                    if (closed.printFailed) {
                      toast.error(fr.caisse.printZFailed);
                      return;
                    }
                    if ("print" in closed && closed.print) {
                      const printResult = await dispatchPrint(closed.print);
                      if (printResult === "printed") {
                        toast.success(fr.caisse.printZOk);
                      } else if (printResult === "printed_browser") {
                        toast.success(fr.caisse.printBrowserOk);
                      } else if (printResult === "agent_down") {
                        toast.error(fr.caisse.printAgentDown);
                      }
                    }
                  });
                }}
              >
                {fr.common.confirm}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
        {sellVouchersDialog}
      </main>
    );
  }

  const partiesOnSelectedTable = order.tableId
    ? waitingOrders.filter((w) => w.tableId === order.tableId).length
    : 0;
  const orderTitle = isCounter
    ? fr.caisse.counter
    : partiesOnSelectedTable > 1
      ? `Table ${selectedTable?.number ?? order.tableNumber ?? "?"} · ${effectivePartyLabel(order.partyLabel)}`
      : `Table ${selectedTable?.number ?? order.tableNumber ?? "?"}`;

  const effectiveWorkMode = workMode;

  const ticketProps = {
    lines: order.lines,
    total: order.totalTtc,
    disabled: pending,
    onChangeQty: changeQty,
    onRemoveDraft: removeDraft,
    onVoidLine: (lineId: string) => setVoidLineId(lineId),
  };

  return (
    <main
      className={cn(
        "bg-muted/20 grid h-dvh grid-cols-1 gap-0",
        effectiveWorkMode === "pay"
          ? "lg:grid-cols-[minmax(0,1fr)_26rem]"
          : "lg:grid-cols-[minmax(0,1fr)_24rem_24rem]",
      )}
    >
      <section className="border-border flex min-h-0 flex-col gap-3 border-r bg-background p-3 pb-24 lg:pb-3">
        <header className="bg-card border-border flex flex-wrap items-center gap-2 rounded-xl border px-2 py-2 shadow-sm">
          <Button
            type="button"
            variant="ghost"
            className="h-11 gap-1.5 px-3"
            onClick={backToFloor}
          >
            <ArrowLeft className="size-4" />
            {fr.common.back}
          </Button>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <p className="truncate text-lg font-semibold">{orderTitle}</p>
              <span
                className={cn(
                  "rounded-full px-2.5 py-0.5 text-xs font-medium",
                  order.status === "SENT"
                    ? "bg-accent/20 text-foreground"
                    : "bg-primary/10 text-primary",
                )}
              >
                {order.status === "SENT"
                  ? fr.salle.atCashier
                  : fr.salle.newOrder}
              </span>
            </div>
            <p className="text-muted-foreground truncate text-xs tabular-nums">
              {!isCounter && selectedTable?.zoneName
                ? `${selectedTable.zoneName} · `
                : ""}
              {fr.caisse.totalCollected} {formatMoney(session.totalCollected)}
              {" · "}
              {fr.caisse.cashBalance} {formatMoney(session.cashBalance)}
            </p>
          </div>
          <div className="bg-muted flex rounded-xl p-1">
            <button
              type="button"
              className={cn(
                "h-9 rounded-lg px-3 text-sm font-medium transition-colors",
                effectiveWorkMode === "pay"
                  ? "bg-card text-foreground shadow-sm"
                  : "text-muted-foreground",
              )}
              onClick={() => setWorkMode("pay")}
            >
              {fr.caisse.workPay}
            </button>
            <button
              type="button"
              className={cn(
                "h-9 rounded-lg px-3 text-sm font-medium transition-colors",
                effectiveWorkMode === "catalog"
                  ? "bg-card text-foreground shadow-sm"
                  : "text-muted-foreground",
              )}
              onClick={() => setWorkMode("catalog")}
            >
              {fr.caisse.workCatalog}
            </button>
          </div>
          {!isCounter ? (
            <div className="border-border flex items-center gap-1 rounded-xl border px-1 py-1">
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="size-10"
                disabled={pending || covers <= 1}
                aria-label="Moins de couverts"
                onClick={() => setCovers((c) => Math.max(1, c - 1))}
              >
                <Minus className="size-4" />
              </Button>
              <span className="min-w-14 text-center text-sm tabular-nums">
                {covers} {fr.salle.covers.toLowerCase()}
              </span>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="size-10"
                disabled={pending || covers >= 99}
                aria-label="Plus de couverts"
                onClick={() => setCovers((c) => Math.min(99, c + 1))}
              >
                <Plus className="size-4" />
              </Button>
            </div>
          ) : null}
        </header>

        {effectiveWorkMode === "catalog" ? (
          <>
            <div className="relative">
              <Search className="text-muted-foreground pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2" />
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={fr.common.search}
                className="h-12 pl-10 text-base"
              />
            </div>

            <div
              role="tablist"
              aria-label={fr.catalog.categories}
              className="flex gap-2 overflow-x-auto pb-1"
            >
              <button
                type="button"
                role="tab"
                aria-selected={categoryId === ""}
                className={cn(
                  "h-11 shrink-0 rounded-full px-4 text-sm font-medium whitespace-nowrap transition-colors",
                  categoryId === ""
                    ? "bg-primary text-primary-foreground"
                    : "bg-muted text-muted-foreground hover:text-foreground",
                )}
                onClick={() => setCategoryId("")}
              >
                {fr.salle.allCategories}
              </button>
              {categories.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  role="tab"
                  aria-selected={categoryId === c.id}
                  className={cn(
                    "h-11 shrink-0 rounded-full px-4 text-sm font-medium whitespace-nowrap transition-colors",
                    categoryId === c.id
                      ? "bg-primary text-primary-foreground"
                      : "bg-muted text-muted-foreground hover:text-foreground",
                  )}
                  onClick={() => setCategoryId(c.id)}
                >
                  {c.name}
                </button>
              ))}
            </div>

            <div className="grid min-h-0 flex-1 auto-rows-max grid-cols-2 gap-2 overflow-auto sm:grid-cols-3 xl:grid-cols-4">
              {filteredProducts.length === 0 ? (
                <p className="text-muted-foreground col-span-full py-12 text-center text-sm">
                  {fr.salle.noProducts}
                </p>
              ) : (
                filteredProducts.map((p) => (
                  <ProductTile
                    key={p.id}
                    name={p.name}
                    priceTtc={p.priceTtc}
                    unavailable={pending}
                    onAdd={() => addProduct(p)}
                  />
                ))
              )}
            </div>
          </>
        ) : (
          <div className="border-border bg-card min-h-0 flex-1 overflow-hidden rounded-xl border p-3 lg:hidden">
            <OrderTicket className="h-full" {...ticketProps} />
          </div>
        )}

        {effectiveWorkMode === "pay" ? (
          <div className="border-border bg-card hidden min-h-0 flex-1 overflow-hidden rounded-xl border p-4 lg:block">
            <OrderTicket className="h-full" {...ticketProps} />
          </div>
        ) : null}
      </section>

      {effectiveWorkMode === "catalog" ? (
        <aside className="border-border bg-card hidden min-h-0 flex-col border-r p-4 lg:flex">
          <OrderTicket className="min-h-0 flex-1" {...ticketProps} />
        </aside>
      ) : null}

      <aside className="bg-card hidden min-h-0 flex-col border-l p-4 lg:flex">
        {paymentPanel}
      </aside>

      <Sheet open={ticketOpen} onOpenChange={setTicketOpen}>
        <SheetTrigger asChild>
          <Button
            type="button"
            className={cn(
              "fixed inset-x-4 z-40 h-14 justify-between px-5 text-base shadow-lg lg:hidden",
              "bottom-[max(1rem,env(safe-area-inset-bottom))]",
            )}
          >
            <span>
              {activeItemCount} {fr.salle.articles}
            </span>
            <span className="tabular-nums font-semibold">
              {formatMoney(order.totalTtc)}
            </span>
          </Button>
        </SheetTrigger>
        <SheetContent
          side="bottom"
          className="flex max-h-[min(90dvh,100svh)] flex-col gap-3 px-4 pt-4"
        >
          <SheetHeader className="shrink-0 p-0">
            <SheetTitle className="flex flex-wrap items-center gap-2">
              <span>
                {fr.salle.orderPanel} · {orderTitle}
              </span>
              <MoneyDisplay amount={order.totalTtc} size="sm" />
            </SheetTitle>
          </SheetHeader>
          <div className="min-h-0 flex-1 space-y-4 overflow-y-auto">
            <OrderTicket {...ticketProps} />
            {paymentPanel}
          </div>
        </SheetContent>
      </Sheet>

      <ManagerApprovalDialog
        open={voidLineId !== null}
        onOpenChange={(open) => {
          if (!open) setVoidLineId(null);
        }}
        action="order.voidLine"
        entityId={voidLineId ?? ""}
        onApproved={(tokenId) => {
          if (!voidLineId || !order) return;
          startTransition(async () => {
            try {
              await voidOrderLineAction({
                orderId: order.id,
                lineId: voidLineId,
                reason: "Annulation manager",
                elevationTokenId: tokenId,
              });
              const nextLines = order.lines.map((l) =>
                l.id === voidLineId ? { ...l, status: "VOIDED" as const } : l,
              );
              setVoidLineId(null);
              toast.success(fr.salle.voidLine);
              if (!orderHasActiveLines(nextLines)) {
                await resumeTableAfterPartyClosed(order.tableId);
                return;
              }
              setOrder((prev) => {
                if (!prev) return prev;
                return {
                  ...prev,
                  version: prev.version + 1,
                  lines: nextLines,
                  totalTtc: orderLinesTotal(nextLines),
                };
              });
            } catch {
              toast.error(fr.common.error);
            }
          });
        }}
      />

      <Dialog
        open={pendingCollect !== null}
        onOpenChange={(open) => {
          if (!open) setPendingCollect(null);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {pendingCollect?.mode === "account"
                ? fr.caisse.putOnAccountConfirmTitle
                : fr.caisse.collectConfirmTitle}
            </DialogTitle>
            <DialogDescription>
              {pendingCollect?.mode === "account"
                ? fr.caisse.putOnAccountConfirmHint
                : fr.caisse.collectConfirmHint}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3 py-1">
            <div className="bg-muted/40 rounded-xl px-4 py-3 text-center">
              <p className="text-muted-foreground text-sm">
                {fr.caisse.amountDue}
              </p>
              <MoneyDisplay amount={confirmAmount} size="xl" className="mt-1" />
            </div>
            {order.companyName ? (
              <p className="text-sm">
                <span className="text-muted-foreground">
                  {fr.caisse.companyAccount} :{" "}
                </span>
                <span className="font-medium">{order.companyName}</span>
              </p>
            ) : null}
            {creditLimitWarning && pendingCollect?.mode === "account" ? (
              <p
                className="bg-warning/15 text-warning-foreground rounded-md px-3 py-2 text-sm"
                role="alert"
              >
                {fr.caisse.creditLimitWarning}
              </p>
            ) : null}
            {pendingCollect ? (
              <ul className="space-y-1 text-sm">
                <li className="text-muted-foreground">
                  {fr.caisse.paymentMethods}
                </li>
                {pendingCollect.drafts.map((d, i) => (
                  <li
                    key={`${d.method}-${i}`}
                    className="flex flex-col gap-0.5"
                  >
                    <div className="flex justify-between gap-2">
                      <span>{METHOD_LABELS[d.method]}</span>
                      <span className="tabular-nums font-medium">
                        {formatMoney(d.amount)}
                      </span>
                    </div>
                    {d.reference ? (
                      <span className="text-muted-foreground text-xs">
                        {fr.caisse.reference} : {d.reference}
                      </span>
                    ) : null}
                  </li>
                ))}
              </ul>
            ) : null}
          </div>
          <DialogFooter className="gap-2 sm:gap-2">
            <Button
              type="button"
              variant="outline"
              className="h-12"
              disabled={pending}
              onClick={() => setPendingCollect(null)}
            >
              {fr.common.cancel}
            </Button>
            <Button
              type="button"
              className="h-12"
              disabled={pending || !pendingCollect}
              onClick={() => {
                if (!pendingCollect) return;
                executeCollect(pendingCollect.drafts);
              }}
            >
              {fr.common.confirm}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      {sellVouchersDialog}
    </main>
  );
}
