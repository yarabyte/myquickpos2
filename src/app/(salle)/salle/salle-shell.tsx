"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useTransition,
} from "react";
import { Lock, ShoppingBag } from "lucide-react";
import { toast } from "sonner";
import { v7 as uuidv7 } from "uuid";
import {
  addOrderLineAction,
  discardEmptyPartyAction,
  getOrderWithDetailsAction,
  listOpenOrdersAction,
  openOrderAction,
  removeDraftLineAction,
  requestBillAction,
  sendOrderAction,
  updateLineQtyAction,
  voidOrderLineAction,
} from "@/app/actions/orders";
import { verifyPinAction } from "@/app/actions/pin";
import { useConfirm } from "@/components/app/confirm-dialog";
import { ManagerApprovalDialog } from "@/components/app/manager-approval-dialog";
import { OrderCustomerBar } from "@/components/app/order-customer-bar";
import { VoucherValidatePanel } from "@/components/app/voucher-validate-panel";
import { LanHubSettings } from "@/components/app/lan-hub-settings";
import { OfflineRuntime } from "@/components/app/offline-runtime";
import { OrderTicket, orderLinesTotal } from "@/components/app/order-ticket";
import { PinPad } from "@/components/app/pin-pad";
import { CategoryMark } from "@/components/app/category-mark";
import { ProductTile } from "@/components/app/product-tile";
import { SalleOrderToolbar } from "@/components/app/salle-order-toolbar";
import { applyPendingSwUpdate } from "@/components/app/register-pwa";
import { useIdleLock } from "@/components/app/use-idle-lock";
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
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import { playOrderSentSound } from "@/lib/ui-sound";
import {
  hasTabletHub,
  hubOrderToPos,
  LanHubError,
  listTabletHubOrders,
  pushSalleDraft,
  rememberRelayActor,
  replayDevice,
  saveLanActor,
  sendHubOrder,
} from "@/lib/lan-relay";
import {
  isNetworkFailure,
  performSalleSend,
  type HubOrder,
  type SalleDraft,
} from "@/lib/lan-relay-logic";
import { categoryTone, categoryToneClass } from "@/lib/salle-category-style";
import { cn } from "@/lib/utils";
import { fr } from "@/i18n/fr";
import type { Money } from "@/lib/money";
import { MoneyDisplay } from "@/components/app/money-display";
import { orderHasActiveLines } from "@/server/domain/order-lines";
import { effectivePartyLabel } from "@/server/domain/party-label";
import {
  aggregateFloorSummary,
  deriveFloorStatuses,
  type FloorTableStatus,
} from "@/server/domain/table-floor-status";
import type {
  PosCategory,
  PosOrder,
  PosProduct,
  PosTable,
} from "@/types/pos-ui";

type Props = {
  restaurantName: string;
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

function mapServerOrder(raw: {
  id: string;
  tableId: string | null;
  status: string;
  version: number;
  covers: number;
  partyLabel?: string | null;
  billRequestedAt?: Date | string | null;
  table?: { number: number } | null;
  customerId?: string | null;
  customer?: {
    id: string;
    customerNumber: string | null;
    firstName: string | null;
    lastName: string | null;
  } | null;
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
    lines,
    totalTtc: orderLinesTotal(lines),
    ...(raw.partyLabel ? { partyLabel: raw.partyLabel } : {}),
    billRequested: Boolean(raw.billRequestedAt),
    customerId: raw.customerId ?? raw.customer?.id ?? null,
    customer: raw.customer ?? null,
  };
}

function partyChoicesFromOrders(
  openOrders: ReadonlyArray<{
    id: string;
    tableId: string | null;
    status: string;
    covers: number;
    lines: ReadonlyArray<{ status: string; qty: number; unitPrice: number }>;
    partyLabel?: string | null;
    billRequestedAt?: Date | string | null;
  }>,
  tableId: string,
): PartyChoice[] {
  return openOrders
    .filter(
      (o) =>
        o.tableId === tableId &&
        (o.status === "OPEN" || o.status === "SENT") &&
        orderHasActiveLines(o.lines),
    )
    .map((o) => {
      const activeLines = o.lines.filter((l) => l.status !== "VOIDED");
      const totalTtc = activeLines.reduce(
        (sum, l) => sum + l.qty * l.unitPrice,
        0,
      ) as Money;
      return {
        id: o.id,
        partyLabel: effectivePartyLabel(o.partyLabel),
        covers: o.covers,
        totalTtc,
        status: o.status as PosOrder["status"],
        billRequested: Boolean(o.billRequestedAt),
      };
    });
}

function salleDraft(
  source: PosOrder,
  coversFallback: number,
): SalleDraft | null {
  const lines: SalleDraft["lines"] = [];
  for (const line of source.lines) {
    if (line.status === "VOIDED") continue;
    if (!line.productId) return null;
    lines.push({ lineId: line.id, productId: line.productId, qty: line.qty });
  }
  return {
    orderId: source.id,
    tableId: source.tableId,
    outlet: source.outlet ?? "SALLE",
    covers: source.covers ?? coversFallback,
    lines,
    ...(source.partyLabel ? { partyLabel: source.partyLabel } : {}),
  };
}

function hubFailureToast(error: unknown) {
  toast.error(
    error instanceof LanHubError && error.reason === "NOT_CONFIGURED"
      ? fr.lan.notConfigured
      : fr.lan.hubUnreachable,
  );
}

export function SalleShell({
  restaurantName,
  tables,
  categories,
  products,
}: Props) {
  const [unlocked, setUnlocked] = useState(false);
  const [pin, setPin] = useState("");
  const [waiterName, setWaiterName] = useState("");
  const [selectedTableId, setSelectedTableId] = useState<string | null>(null);
  const [order, setOrder] = useState<PosOrder | null>(null);
  const [categoryId, setCategoryId] = useState<string>("");
  const [search, setSearch] = useState("");
  const [covers, setCovers] = useState(2);
  const [voidLineId, setVoidLineId] = useState<string | null>(null);
  const [ticketOpen, setTicketOpen] = useState(false);
  const [postSendOpen, setPostSendOpen] = useState(false);
  /** Hide « Groupe 1 » when the table has a single party. */
  const [partiesOnTable, setPartiesOnTable] = useState(1);
  const [partyPickerTableId, setPartyPickerTableId] = useState<string | null>(
    null,
  );
  const [partyChoices, setPartyChoices] = useState<PartyChoice[]>([]);
  const [partyFromHub, setPartyFromHub] = useState(false);
  const hubCacheRef = useRef<HubOrder[]>([]);

  useEffect(() => {
    if (!unlocked) return;
    void rememberRelayActor();
    const tick = () => {
      void replayDevice("tablet");
    };
    tick();
    const timer = window.setInterval(tick, 20_000);
    window.addEventListener("online", tick);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("online", tick);
    };
  }, [unlocked]);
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
  const [pending, startTransition] = useTransition();
  const confirm = useConfirm();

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
      setFloorSummaries(summaries);
    } catch {
      /* keep last known statuses */
    }
  }, [tables]);

  const orderIdRef = useRef(order?.id ?? null);
  const pendingRef = useRef(pending);

  useEffect(() => {
    orderIdRef.current = order?.id ?? null;
    pendingRef.current = pending;
  }, [order?.id, pending]);

  const refreshLiveFloor = useCallback(async () => {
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
      setFloorSummaries(summaries);
      if (selectedTableId) {
        let count = 1;
        for (const [tableId, summary] of Object.entries(summaries)) {
          if (tableId === selectedTableId) count = summary.partyCount;
        }
        setPartiesOnTable(count);
      }

      const currentId = orderIdRef.current;
      if (!currentId) return;
      const fresh = openOrders.find((o) => o.id === currentId);
      if (!fresh) {
        let closedStatus: string | null = null;
        try {
          const closed = await getOrderWithDetailsAction({
            orderId: currentId,
          });
          closedStatus = closed.status;
        } catch {
          closedStatus = null;
        }
        if (orderIdRef.current !== currentId) return;
        if (closedStatus === "VOID" && selectedTableId) {
          const parties = openOrders.filter(
            (item) =>
              item.tableId === selectedTableId &&
              (item.status === "OPEN" || item.status === "SENT") &&
              orderHasActiveLines(item.lines),
          );
          setTicketOpen(false);
          setPostSendOpen(false);
          if (parties.length === 1 && parties[0]) {
            resumeParty(parties[0], 1);
            return;
          }
          if (parties.length > 1) {
            setOrder(null);
            setPartyFromHub(false);
            setPartyPickerTableId(selectedTableId);
            setPartyChoices(
              partyChoicesFromOrders(openOrders, selectedTableId),
            );
            return;
          }
          setSelectedTableId(null);
          setOrder(null);
          setPartyPickerTableId(null);
          setPartyChoices([]);
          return;
        }
        toast.success(fr.salle.tablePaid);
        setSelectedTableId(null);
        setOrder(null);
        setTicketOpen(false);
        setPostSendOpen(false);
        setPartyPickerTableId(null);
        setPartyChoices([]);
        return;
      }
      if (!pendingRef.current) {
        setOrder(mapServerOrder(fresh));
      }
    } catch {
      /* keep last known statuses */
    }
  }, [tables, selectedTableId]);

  useEffect(() => {
    if (!unlocked) return;
    const id = window.setTimeout(() => {
      void refreshLiveFloor();
    }, 0);
    return () => {
      window.clearTimeout(id);
    };
  }, [unlocked, selectedTableId, refreshLiveFloor]);

  useEffect(() => {
    if (!unlocked) return;

    let cancelled = false;
    let debounceTimer: ReturnType<typeof setTimeout> | null = null;

    function scheduleRefresh() {
      if (debounceTimer) clearTimeout(debounceTimer);
      debounceTimer = setTimeout(() => {
        if (!cancelled) void refreshLiveFloor();
      }, 250);
    }

    const source = new EventSource("/api/salle/events");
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

    const poll = window.setInterval(() => {
      if (!cancelled) void refreshLiveFloor();
    }, 4_000);

    function onVisibility() {
      if (document.visibilityState === "visible" && !cancelled) {
        void refreshLiveFloor();
      }
    }
    document.addEventListener("visibilitychange", onVisibility);

    return () => {
      cancelled = true;
      source.close();
      window.clearInterval(poll);
      if (debounceTimer) clearTimeout(debounceTimer);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [unlocked, refreshLiveFloor]);

  const lockTablet = useCallback(() => {
    void applyPendingSwUpdate();
    setUnlocked(false);
    setPin("");
  }, []);

  useIdleLock(unlocked, () => {
    lockTablet();
    toast.message(fr.salle.idleLocked);
  });

  const gridTables: TableGridItem[] = useMemo(
    () =>
      tables.map((t) => {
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
    [tables, floorStatuses, floorSummaries],
  );

  const filteredProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return products.filter((p) => {
      if (categoryId && p.categoryId !== categoryId) return false;
      if (q && !p.name.toLowerCase().includes(q)) return false;
      return p.isAvailable;
    });
  }, [products, categoryId, search]);

  const categoryNameById = useMemo(() => {
    const names = new Map<string, string>();
    for (const category of categories) names.set(category.id, category.name);
    return names;
  }, [categories]);

  const selectedTable = tables.find((t) => t.id === selectedTableId);
  const activeItemCount =
    order?.lines
      .filter((l) => l.status !== "VOIDED")
      .reduce((n, l) => n + l.qty, 0) ?? 0;
  const draftItemCount =
    order?.lines
      .filter((l) => l.status === "DRAFT")
      .reduce((n, l) => n + l.qty, 0) ?? 0;
  const isAtCashier = order?.status === "SENT";

  function unlockWithPin(nextPin: string) {
    if (nextPin.length !== 4 || pending) return;
    startTransition(async () => {
      const result = await verifyPinAction({ pin: nextPin });
      if (!result.ok) {
        toast.error(
          result.reason === "LOCKED"
            ? fr.pin.locked
            : result.reason === "INVALID"
              ? "PIN incorrect"
              : fr.common.error,
        );
        setPin("");
        return;
      }
      setWaiterName(result.firstName);
      if (result.deviceId) {
        void saveLanActor(result.userId, result.deviceId);
      }
      setUnlocked(true);
      setPin("");
    });
  }

  function onPinChange(value: string) {
    setPin(value);
    if (value.length === 4) {
      unlockWithPin(value);
    }
  }

  function openCreatedOrder(
    created: {
      id: string;
      tableId: string | null;
      status: PosOrder["status"];
      version: number;
      covers: number;
      partyLabel?: string | null;
      table?: { number: number } | null;
    },
    tableId: string,
    partyCount = 1,
  ) {
    setSelectedTableId(tableId);
    setPartiesOnTable(partyCount);
    setOrder({
      id: created.id,
      tableId: created.tableId,
      ...(created.table ? { tableNumber: created.table.number } : {}),
      status: created.status,
      version: created.version,
      covers: created.covers,
      totalTtc: 0,
      lines: [],
      ...(created.partyLabel ? { partyLabel: created.partyLabel } : {}),
    });
    setCovers(created.covers);
    setFloorStatuses((prev) => ({ ...prev, [tableId]: "OCCUPIED" }));
    setPartyPickerTableId(null);
    setPartyChoices([]);
  }

  function resumeParty(
    raw: Parameters<typeof mapServerOrder>[0],
    partyCount = 1,
  ) {
    const mapped = mapServerOrder(raw);
    setSelectedTableId(mapped.tableId);
    setPartiesOnTable(partyCount);
    setOrder(mapped);
    setCovers(mapped.covers ?? 2);
    setPartyPickerTableId(null);
    setPartyChoices([]);
    if (mapped.status === "SENT") {
      toast.message(fr.salle.orderResumed);
    }
  }

  const showPartyLabel = partiesOnTable > 1;
  const partySuffix = showPartyLabel
    ? ` · ${effectivePartyLabel(order?.partyLabel)}`
    : "";

  function openHubParty(hubOrder: HubOrder, partyCount: number) {
    const pos = hubOrderToPos(hubOrder);
    setSelectedTableId(pos.tableId);
    setPartiesOnTable(partyCount);
    setOrder(pos);
    setCovers(pos.covers ?? 1);
    if (pos.tableId) {
      setFloorStatuses((prev) => ({
        ...prev,
        [pos.tableId as string]:
          pos.status === "SENT" ? "AT_CASHIER" : "OCCUPIED",
      }));
    }
    setPartyPickerTableId(null);
    setPartyChoices([]);
    setPartyFromHub(false);
  }

  async function createPartyOffline(
    tableId: string,
    partyCovers: number,
    partyCount: number,
  ) {
    const table = tables.find((t) => t.id === tableId);
    const hub = await pushSalleDraft({
      orderId: uuidv7(),
      tableId,
      outlet: "SALLE",
      covers: partyCovers,
      lines: [],
    });
    if (!hub) throw new LanHubError("HUB_ERROR");
    const pos = hubOrderToPos(hub);
    setSelectedTableId(tableId);
    setPartiesOnTable(partyCount);
    setOrder({
      ...pos,
      ...(table ? { tableNumber: table.number } : {}),
    });
    setCovers(partyCovers);
    setFloorStatuses((prev) => ({ ...prev, [tableId]: "OCCUPIED" }));
    setPartyPickerTableId(null);
    setPartyChoices([]);
    setPartyFromHub(false);
  }

  function createPartyOnTable(
    tableId: string,
    partyCovers: number,
    partyCount = Math.max(partyChoices.length + 1, 1),
  ) {
    startTransition(async () => {
      try {
        const id = uuidv7();
        const created = await openOrderAction({
          id,
          tableId,
          outlet: "SALLE",
          covers: partyCovers,
        });
        openCreatedOrder(created, tableId, partyCount);
      } catch (error) {
        if (!isNetworkFailure(error)) {
          toast.error(fr.common.error);
          setSelectedTableId(null);
          setOrder(null);
          setPartyPickerTableId(null);
          return;
        }
        try {
          await createPartyOffline(tableId, partyCovers, partyCount);
        } catch (hubError) {
          hubFailureToast(hubError);
          setSelectedTableId(null);
          setOrder(null);
          setPartyPickerTableId(null);
        }
      }
    });
  }

  function startNewPartyOnCurrentTable() {
    if (!selectedTableId) return;
    const table = tables.find((t) => t.id === selectedTableId);
    const current = order;
    const tableId = selectedTableId;
    const coversForParty = Math.min(2, table?.seats ?? 2);
    startTransition(async () => {
      if (current && !orderHasActiveLines(current.lines)) {
        try {
          await discardEmptyIfNeeded(current);
        } catch {
          toast.error(fr.common.error);
          return;
        }
      }
      createPartyOnTable(tableId, coversForParty, partiesOnTable + 1);
    });
  }

  function openPartyPicker(tableId: string) {
    startTransition(async () => {
      try {
        const openOrders = await listOpenOrdersAction({});
        const choices = partyChoicesFromOrders(openOrders, tableId);
        if (choices.length === 0) {
          toast.error(fr.common.error);
          return;
        }
        setPartyPickerTableId(tableId);
        setPartyChoices(choices);
        setPartyFromHub(false);
      } catch (error) {
        if (!isNetworkFailure(error)) {
          toast.error(fr.common.error);
          return;
        }
        try {
          const hubOrders = await listTabletHubOrders();
          hubCacheRef.current = hubOrders;
          const choices = hubOrders
            .filter(
              (order) =>
                order.tableId === tableId &&
                order.status !== "PAID" &&
                order.lines.length > 0,
            )
            .map((order) => ({
              id: order.id,
              partyLabel: effectivePartyLabel(order.partyLabel),
              covers: order.covers,
              totalTtc: order.totalTtc as Money,
              status: order.status,
              billRequested: false,
            }));
          if (choices.length === 0) {
            toast.error(fr.lan.hubUnreachable);
            return;
          }
          setPartyFromHub(true);
          setPartyPickerTableId(tableId);
          setPartyChoices(choices);
        } catch (hubError) {
          hubFailureToast(hubError);
        }
      }
    });
  }

  function selectTable(tableId: string) {
    const table = tables.find((t) => t.id === tableId);
    const defaultCovers = Math.min(Math.max(table?.seats ?? 2, 1), 12);
    setCovers(defaultCovers);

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
        if (activeParties.length === 1) {
          const only = activeParties[0];
          if (only) resumeParty(only, 1);
          return;
        }
        setPartyFromHub(false);
        setPartyPickerTableId(tableId);
        setPartyChoices(partyChoicesFromOrders(openOrders, tableId));
        return;
      } catch (error) {
        if (!isNetworkFailure(error)) {
          toast.error(fr.common.error);
          return;
        }
        try {
          const hubOrders = await listTabletHubOrders();
          hubCacheRef.current = hubOrders;
          for (const empty of hubOrders) {
            if (
              empty.tableId !== tableId ||
              empty.status !== "OPEN" ||
              empty.lines.length > 0
            ) {
              continue;
            }
            await pushSalleDraft({
              orderId: empty.id,
              tableId: empty.tableId,
              outlet: empty.outlet,
              covers: empty.covers,
              lines: [],
              ...(empty.partyLabel ? { partyLabel: empty.partyLabel } : {}),
            });
          }
          const parties = hubOrders.filter(
            (order) =>
              order.tableId === tableId &&
              order.status !== "PAID" &&
              order.lines.length > 0,
          );
          if (parties.length === 0) {
            await createPartyOffline(tableId, defaultCovers, 1);
            return;
          }
          if (parties.length === 1 && parties[0]) {
            openHubParty(parties[0], 1);
            return;
          }
          setPartyFromHub(true);
          setPartyPickerTableId(tableId);
          setPartyChoices(
            parties.map((order) => ({
              id: order.id,
              partyLabel: effectivePartyLabel(order.partyLabel),
              covers: order.covers,
              totalTtc: order.totalTtc as Money,
              status: order.status,
              billRequested: false,
            })),
          );
        } catch (hubError) {
          hubFailureToast(hubError);
        }
      }
    });
  }

  function pickExistingParty(orderId: string) {
    const count = Math.max(partyChoices.length, 2);
    if (partyFromHub) {
      const found = hubCacheRef.current.find((order) => order.id === orderId);
      if (!found) {
        toast.error(fr.common.error);
        return;
      }
      openHubParty(found, count);
      return;
    }
    startTransition(async () => {
      try {
        const openOrders = await listOpenOrdersAction({});
        const found = openOrders.find((o) => o.id === orderId);
        if (!found) {
          toast.error(fr.common.error);
          return;
        }
        resumeParty(found, count);
      } catch {
        toast.error(fr.common.error);
      }
    });
  }

  async function discardEmptyIfNeeded(current: PosOrder | null) {
    if (!current || orderHasActiveLines(current.lines)) return;
    if (current.hub) {
      const draft = salleDraft({ ...current, lines: [] }, current.covers ?? 1);
      if (draft) await pushSalleDraft(draft);
      return;
    }
    await discardEmptyPartyAction({
      orderId: current.id,
      expectedVersion: current.version,
    });
  }

  function clearOrderScreen() {
    setSelectedTableId(null);
    setOrder(null);
    setTicketOpen(false);
    setPostSendOpen(false);
    setPartyPickerTableId(null);
    setPartyChoices([]);
  }

  function backToFloor() {
    const current = order;
    clearOrderScreen();
    startTransition(async () => {
      try {
        await discardEmptyIfNeeded(current);
      } catch {
        /* the floor refresh drops a party already closed */
      }
      void refreshFloorStatuses();
    });
  }

  async function resumeTableAfterPartyClosed(tableId: string | null) {
    setTicketOpen(false);
    setPostSendOpen(false);
    if (!tableId) {
      clearOrderScreen();
      void refreshFloorStatuses();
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
        resumeParty(parties[0], 1);
        void refreshFloorStatuses();
        return;
      }
      if (parties.length > 1) {
        setOrder(null);
        setSelectedTableId(tableId);
        setPartyFromHub(false);
        setPartyPickerTableId(tableId);
        setPartyChoices(partyChoicesFromOrders(openOrders, tableId));
        void refreshFloorStatuses();
        return;
      }
    } catch (error) {
      if (isNetworkFailure(error)) {
        try {
          const hubOrders = await listTabletHubOrders();
          hubCacheRef.current = hubOrders;
          const parties = hubOrders.filter(
            (item) =>
              item.tableId === tableId &&
              item.status !== "PAID" &&
              item.lines.length > 0,
          );
          if (parties.length === 1 && parties[0]) {
            openHubParty(parties[0], 1);
            return;
          }
        } catch (hubError) {
          hubFailureToast(hubError);
        }
      }
    }
    clearOrderScreen();
    void refreshFloorStatuses();
  }

  function promoteDraftsLocally(prev: PosOrder): PosOrder {
    const lines = prev.lines.map((l) =>
      l.status === "DRAFT" ? { ...l, status: "SENT" as const } : l,
    );
    return {
      ...prev,
      status: "SENT",
      version: prev.version + 1,
      lines,
      totalTtc: orderLinesTotal(lines),
    };
  }

  async function mirrorHub(next: PosOrder, previous: PosOrder) {
    try {
      const draft = salleDraft(next, next.covers ?? covers);
      if (!draft) throw new LanHubError("NOT_CONFIGURED");
      const saved = await pushSalleDraft(draft);
      if (!saved) {
        await resumeTableAfterPartyClosed(next.tableId);
        return;
      }
      setOrder(hubOrderToPos(saved));
    } catch (error) {
      setOrder(previous);
      hubFailureToast(error);
    }
  }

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

    const base = order;
    const offline =
      base.hub === true ||
      (typeof navigator !== "undefined" && navigator.onLine === false);
    const draftLine = {
      id: uuidv7(),
      productId: product.id,
      qty: 1,
      name: product.name,
      unitPrice: product.priceTtc as Money,
      lineTotal: product.priceTtc as Money,
      status: "DRAFT" as const,
    };
    const hubNext: PosOrder = {
      ...base,
      hub: true,
      totalTtc: (base.totalTtc + product.priceTtc) as Money,
      lines: [...base.lines, draftLine],
    };

    if (offline) {
      setOrder(hubNext);
      startTransition(async () => {
        await mirrorHub(hubNext, base);
      });
      return;
    }

    startTransition(async () => {
      try {
        const line = await addOrderLineAction({
          orderId: base.id,
          productId: product.id,
          qty: 1,
          expectedVersion: base.version,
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
        if (typeof navigator !== "undefined" && navigator.vibrate) {
          navigator.vibrate(10);
        }
      } catch (error) {
        if (!isNetworkFailure(error)) {
          toast.error(fr.common.error);
          return;
        }
        setOrder(hubNext);
        await mirrorHub(hubNext, base);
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
    const optimistic = {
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
    };
    optimistic.totalTtc = orderLinesTotal(optimistic.lines);
    setOrder(optimistic);
    const offline =
      previous.hub === true ||
      (typeof navigator !== "undefined" && navigator.onLine === false);

    startTransition(async () => {
      if (offline) {
        await mirrorHub({ ...optimistic, hub: true }, previous);
        return;
      }
      try {
        await updateLineQtyAction({
          orderId: previous.id,
          lineId,
          qty,
          expectedVersion: previous.version,
        });
        if (typeof navigator !== "undefined" && navigator.vibrate) {
          navigator.vibrate(8);
        }
      } catch (error) {
        if (!isNetworkFailure(error)) {
          setOrder(previous);
          toast.error(fr.common.error);
          return;
        }
        await mirrorHub({ ...optimistic, hub: true }, previous);
      }
    });
  }

  function removeDraft(lineId: string) {
    if (!order || pending) return;
    const previous = order;
    const optimistic = {
      ...order,
      version: order.version + 1,
      lines: order.lines.filter((l) => l.id !== lineId),
    };
    optimistic.totalTtc = orderLinesTotal(optimistic.lines);
    setOrder(optimistic);
    const offline =
      previous.hub === true ||
      (typeof navigator !== "undefined" && navigator.onLine === false);

    startTransition(async () => {
      if (offline) {
        await mirrorHub({ ...optimistic, hub: true }, previous);
        return;
      }
      try {
        const result = await removeDraftLineAction({
          orderId: previous.id,
          lineId,
          expectedVersion: previous.version,
        });
        if (result.closed || !orderHasActiveLines(optimistic.lines)) {
          await resumeTableAfterPartyClosed(previous.tableId);
        }
      } catch (error) {
        if (!isNetworkFailure(error)) {
          setOrder(previous);
          toast.error(fr.common.error);
          return;
        }
        await mirrorHub({ ...optimistic, hub: true }, previous);
      }
    });
  }

  function sendOrder() {
    if (!order) return;
    const snapshot = order;
    const wasRecall = snapshot.status === "SENT";
    const draftCount = draftItemCount;
    const forceHub =
      snapshot.hub === true ||
      (typeof navigator !== "undefined" && navigator.onLine === false);
    startTransition(async () => {
      const result = await performSalleSend({
        forceHub,
        hubReady: await hasTabletHub(),
        sendToServer: async () => {
          await sendOrderAction({
            orderId: snapshot.id,
            expectedVersion: snapshot.version,
          });
        },
        sendToHub: async () => {
          const draft = salleDraft(snapshot, snapshot.covers ?? covers);
          if (!draft) throw new LanHubError("NOT_CONFIGURED");
          await pushSalleDraft(draft);
          await sendHubOrder(snapshot.id);
        },
      });
      if (!result.ok) {
        toast.error(
          result.reason === "NOT_CONFIGURED"
            ? fr.lan.notConfigured
            : result.reason === "UNREACHABLE"
              ? fr.lan.hubUnreachable
              : fr.common.error,
        );
        return;
      }
      playOrderSentSound();
      if (typeof navigator !== "undefined" && navigator.vibrate) {
        navigator.vibrate([20, 40, 20]);
      }
      const tableId = snapshot.tableId;
      setOrder((prev) =>
        prev
          ? {
              ...promoteDraftsLocally(prev),
              ...(result.via === "hub" ? { hub: true } : {}),
            }
          : prev,
      );
      setTicketOpen(false);
      setPostSendOpen(true);
      if (tableId) {
        setFloorStatuses((prev) => ({ ...prev, [tableId]: "AT_CASHIER" }));
      }
      toast.success(
        result.via === "hub"
          ? fr.lan.sentOffline
          : wasRecall
            ? fr.salle.articlesResent.replace("{n}", String(draftCount))
            : fr.salle.orderSent,
      );
    });
  }

  function requestBill() {
    if (!order || activeItemCount <= 0 || pending) return;
    const snapshot = order;
    const tableNumber = selectedTable?.number ?? snapshot.tableNumber ?? "?";
    const drafts = draftItemCount;
    const needsSend = snapshot.status === "OPEN" || drafts > 0;

    void (async () => {
      if (drafts > 0) {
        const ok = await confirm({
          title: fr.salle.additionWithDraftsTitle,
          description: fr.salle.additionWithDraftsHint.replace(
            "{n}",
            String(drafts),
          ),
          confirmLabel: fr.salle.requestBillPrimary,
          tone: "warning",
        });
        if (!ok) return;
      }

      startTransition(async () => {
        try {
          let version = snapshot.version;
          if (needsSend) {
            await sendOrderAction({
              orderId: snapshot.id,
              expectedVersion: version,
            });
            version += 1;
            playOrderSentSound();
          }
          await requestBillAction({ orderId: snapshot.id });
          toast.success(
            needsSend && drafts > 0
              ? fr.salle.orderSentAndBill
              : fr.salle.billRequestedToast.replace("{n}", String(tableNumber)),
          );
          setPostSendOpen(false);
          setTicketOpen(false);
          setSelectedTableId(null);
          setOrder(null);
          void refreshFloorStatuses();
        } catch (error) {
          if (needsSend && isNetworkFailure(error)) {
            const fallback = await performSalleSend({
              forceHub: true,
              hubReady: await hasTabletHub(),
              sendToServer: async () => undefined,
              sendToHub: async () => {
                const draft = salleDraft(snapshot, snapshot.covers ?? covers);
                if (!draft) throw new LanHubError("NOT_CONFIGURED");
                await pushSalleDraft(draft);
                await sendHubOrder(snapshot.id);
              },
            });
            if (fallback.ok) {
              toast.success(fr.lan.sentOffline);
              setPostSendOpen(false);
              setTicketOpen(false);
              setSelectedTableId(null);
              setOrder(null);
              return;
            }
            toast.error(
              fallback.reason === "NOT_CONFIGURED"
                ? fr.lan.notConfigured
                : fr.lan.hubUnreachable,
            );
            return;
          }
          toast.error(fr.common.error);
        }
      });
    })();
  }

  function requestBillFromPostSend() {
    setPostSendOpen(false);
    requestBill();
  }

  const canSend =
    !pending && (isAtCashier ? draftItemCount > 0 : activeItemCount > 0);
  const canRequestBill = !pending && activeItemCount > 0;
  const orderStatusLabel = order?.billRequested
    ? fr.salle.billRequested
    : isAtCashier
      ? fr.salle.atCashier
      : fr.salle.orderInProgress;

  async function refreshCurrentOrder() {
    if (!order) return;
    try {
      const openOrders = await listOpenOrdersAction({});
      const fresh = openOrders.find((o) => o.id === order.id);
      if (fresh) setOrder(mapServerOrder(fresh));
    } catch {
      toast.error(fr.common.error);
    }
  }

  const ticketFooter = (
    <div className="mt-3 flex flex-col gap-2">
      {order ? (
        <>
          <OrderCustomerBar
            orderId={order.id}
            expectedVersion={order.version}
            customer={order.customer}
            disabled={pending || order.hub === true}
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
              void refreshCurrentOrder();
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
              void refreshCurrentOrder();
            }}
          />
          <VoucherValidatePanel
            orderId={order.id}
            expectedVersion={order.version}
            disabled={pending}
            onApplied={() => {
              void refreshCurrentOrder();
            }}
          />
        </>
      ) : null}
      {order?.billRequested ? (
        <Button type="button" className="h-12 text-base" onClick={backToFloor}>
          {fr.salle.postSendFloor}
        </Button>
      ) : isAtCashier && draftItemCount === 0 ? (
        <Button
          type="button"
          disabled={!canRequestBill}
          className="h-12 text-base"
          onClick={requestBill}
        >
          {fr.salle.requestBillPrimary}
        </Button>
      ) : (
        <>
          <Button
            type="button"
            disabled={!canSend}
            className="h-12 text-base"
            onClick={sendOrder}
          >
            {isAtCashier
              ? fr.salle.resendArticles.replace("{n}", String(draftItemCount))
              : fr.salle.sendToCashier}
          </Button>
          <Button
            type="button"
            variant="outline"
            disabled={!canRequestBill}
            className="h-12 text-base"
            onClick={requestBill}
          >
            {fr.salle.requestBill}
          </Button>
        </>
      )}
    </div>
  );

  const partyPickerSheet = (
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
        className="flex max-h-[min(80dvh,100svh)] flex-col gap-3 px-4 pt-4"
      >
        <SheetHeader className="shrink-0 p-0">
          <SheetTitle>
            {fr.salle.partiesOnTable}
            {partyPickerTableId
              ? ` · T${tables.find((t) => t.id === partyPickerTableId)?.number ?? "?"}`
              : ""}
          </SheetTitle>
        </SheetHeader>
        <ul className="min-h-0 space-y-2 overflow-y-auto">
          {partyChoices.map((p) => (
            <li key={p.id}>
              <button
                type="button"
                disabled={pending}
                className="border-border hover:bg-muted/50 flex w-full items-center justify-between gap-3 rounded-xl border p-4 text-left"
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
          className="h-12 w-full shrink-0"
          disabled={pending || !partyPickerTableId}
          onClick={() => {
            if (!partyPickerTableId) return;
            const table = tables.find((t) => t.id === partyPickerTableId);
            createPartyOnTable(
              partyPickerTableId,
              Math.min(2, table?.seats ?? 2),
              partyChoices.length + 1,
            );
          }}
        >
          {fr.salle.newParty}
        </Button>
      </SheetContent>
    </Sheet>
  );

  if (!unlocked) {
    return (
      <main className="flex h-dvh flex-col items-center justify-center gap-3 overflow-y-auto p-3 landscape:gap-2 landscape:p-2">
        <h1 className="text-2xl font-semibold landscape:text-xl">
          {restaurantName}
        </h1>
        <OfflineRuntime
          pathLabel={fr.salle.title}
          className="mb-1"
          showInstall={false}
        />
        <LanHubSettings mode="salle" />
        <p className="text-muted-foreground text-sm">{fr.login.pinTitle}</p>
        <PinPad
          value={pin}
          disabled={pending}
          onChange={(value) => {
            onPinChange(value);
          }}
        />
      </main>
    );
  }

  if (!selectedTableId || !order) {
    return (
      <main className="flex h-dvh flex-col gap-3 p-3 pb-[env(safe-area-inset-bottom)]">
        <header className="flex items-center justify-between gap-2">
          <div>
            <h1 className="text-xl font-semibold">{restaurantName}</h1>
            <p className="text-muted-foreground text-sm">{waiterName}</p>
          </div>
          <div className="flex items-center gap-2">
            <OfflineRuntime pathLabel={fr.salle.title} />
            <LanHubSettings mode="salle" />
            <Button
              type="button"
              variant="outline"
              className="h-11"
              onClick={lockTablet}
            >
              <Lock className="size-4" aria-hidden />
              Verrouiller
            </Button>
          </div>
        </header>
        <h2 className="text-lg font-medium">{fr.salle.floorPlan}</h2>
        <div className="min-h-0 flex-1 overflow-auto">
          <TableGrid tables={gridTables} onSelect={selectTable} />
        </div>
        {pending ? (
          <p
            className="text-muted-foreground text-center text-sm"
            aria-live="polite"
          >
            …
          </p>
        ) : null}

        {partyPickerSheet}
      </main>
    );
  }

  return (
    <main className="grid h-dvh grid-cols-1 gap-0 salle-split:grid-cols-[minmax(0,1fr)_minmax(16.5rem,20rem)]">
      <section className="border-border flex min-h-0 flex-col gap-2 border-r p-2 pb-24 salle-split:pb-2">
        <SalleOrderToolbar
          tableNumber={selectedTable?.number}
          zoneName={selectedTable?.zoneName}
          partySuffix={partySuffix}
          statusLabel={orderStatusLabel}
          search={search}
          covers={covers}
          pending={pending || !selectedTableId}
          showSwitchParty={partiesOnTable > 1}
          onBack={backToFloor}
          onSearch={setSearch}
          onNewParty={startNewPartyOnCurrentTable}
          onSwitchParty={() => {
            if (selectedTableId) openPartyPicker(selectedTableId);
          }}
          onCoversChange={setCovers}
        />

        {isAtCashier && !order.billRequested ? (
          <div
            role="status"
            className="border-accent bg-accent/10 rounded-xl border px-3 py-2.5 text-sm font-medium"
          >
            {draftItemCount > 0
              ? fr.salle.recallBannerActive
              : fr.salle.recallBanner}
          </div>
        ) : null}
        {order.billRequested ? (
          <div
            role="status"
            className="border-accent bg-accent/15 rounded-xl border px-3 py-2.5 text-sm font-medium"
          >
            {fr.salle.billRequested}
          </div>
        ) : null}

        <div
          role="tablist"
          aria-label="Catégories"
          className="flex gap-2 overflow-x-auto pb-1"
        >
          <button
            type="button"
            role="tab"
            aria-selected={categoryId === ""}
            className={cn(
              "inline-flex h-11 shrink-0 items-center gap-1.5 rounded-full border px-3 text-sm font-medium whitespace-nowrap transition-colors",
              categoryId === ""
                ? "border-primary bg-primary text-primary-foreground"
                : "border-border bg-muted text-muted-foreground hover:text-foreground",
            )}
            onClick={() => setCategoryId("")}
          >
            <CategoryMark name="" />
            {fr.salle.allCategories}
          </button>
          {categories.map((c) => {
            const tone = categoryToneClass(categoryTone(c.name));
            const selected = categoryId === c.id;
            return (
              <button
                key={c.id}
                type="button"
                role="tab"
                aria-selected={selected}
                className={cn(
                  "inline-flex h-11 shrink-0 items-center gap-1.5 rounded-full border px-3 text-sm font-medium whitespace-nowrap transition-colors",
                  selected
                    ? "border-primary bg-primary text-primary-foreground"
                    : tone.chip,
                )}
                onClick={() => setCategoryId(c.id)}
              >
                <CategoryMark name={c.name} />
                {c.name}
              </button>
            );
          })}
        </div>

        <div className="grid min-h-0 flex-1 auto-rows-max grid-cols-2 gap-2 overflow-auto salle-split:grid-cols-2 lg:grid-cols-3">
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
                categoryName={categoryNameById.get(p.categoryId) ?? p.name}
                unavailable={pending}
                onAdd={() => addProduct(p)}
              />
            ))
          )}
        </div>
      </section>

      <aside className="bg-card hidden min-h-0 flex-col p-3 salle-split:flex">
        <OrderTicket
          className="h-full overflow-hidden"
          lines={order.lines}
          total={order.totalTtc}
          disabled={pending}
          onVoidLine={(lineId) => setVoidLineId(lineId)}
          onChangeQty={changeQty}
          onRemoveDraft={removeDraft}
          footer={ticketFooter}
        />
      </aside>

      <Sheet open={ticketOpen} onOpenChange={setTicketOpen}>
        <SheetTrigger asChild>
          <Button
            type="button"
            className={cn(
              "fixed inset-x-3 z-40 h-14 text-base shadow-lg salle-split:hidden",
              "bottom-[max(1rem,env(safe-area-inset-bottom))]",
            )}
          >
            <ShoppingBag className="size-5" aria-hidden />
            {activeItemCount} {fr.salle.articles} · {order.totalTtc} XAF
          </Button>
        </SheetTrigger>
        <SheetContent
          side="bottom"
          className="flex max-h-[min(88dvh,100svh)] flex-col gap-3 px-4 pt-4"
        >
          <SheetHeader className="shrink-0 p-0">
            <SheetTitle>
              {fr.salle.orderPanel} · Table {selectedTable?.number}
            </SheetTitle>
          </SheetHeader>
          <OrderTicket
            className="min-h-0 grow overflow-hidden"
            lines={order.lines}
            total={order.totalTtc}
            disabled={pending}
            onVoidLine={(lineId) => setVoidLineId(lineId)}
            onChangeQty={changeQty}
            onRemoveDraft={removeDraft}
            footer={ticketFooter}
          />
        </SheetContent>
      </Sheet>

      <Dialog
        open={postSendOpen}
        onOpenChange={(open) => {
          if (!open) setPostSendOpen(false);
        }}
      >
        <DialogContent className="max-w-md gap-4 sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{fr.salle.postSendTitle}</DialogTitle>
            <DialogDescription>
              Table {selectedTable?.number ?? order.tableNumber ?? "?"}
              {partySuffix}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="flex flex-col gap-2 sm:flex-col">
            <Button
              type="button"
              className="h-14 w-full text-base"
              disabled={pending}
              onClick={() => setPostSendOpen(false)}
            >
              {fr.salle.postSendAddMore}
            </Button>
            <Button
              type="button"
              variant="secondary"
              className="h-14 w-full text-base"
              disabled={pending}
              onClick={requestBillFromPostSend}
            >
              {fr.salle.requestBillPrimary}
            </Button>
            <Button
              type="button"
              variant="outline"
              className="h-14 w-full text-base"
              disabled={pending}
              onClick={backToFloor}
            >
              {fr.salle.postSendFloor}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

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
      {partyPickerSheet}
    </main>
  );
}
