"use client";

import { Armchair, Pencil, Plus, Trash2 } from "lucide-react";
import { useMemo, useState, useTransition } from "react";
import { toast } from "sonner";
import {
  createTableAction,
  createZoneAction,
  softDeleteTableAction,
  softDeleteZoneAction,
  updateTableAction,
  updateZoneAction,
} from "@/app/actions/tables";
import { useConfirm } from "@/components/app/confirm-dialog";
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
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { fr } from "@/i18n/fr";
import { cn } from "@/lib/utils";

export type FloorZone = {
  id: string;
  name: string;
  tables: { id: string; number: number; seats: number }[];
};

type FloorTable = FloorZone["tables"][number] & { zoneId: string };

type FloorAdminProps = {
  initialZones: FloorZone[];
};

export function FloorAdmin({ initialZones }: FloorAdminProps) {
  const [zones, setZones] = useState(initialZones);
  const [zoneName, setZoneName] = useState("");
  const [tableSeats, setTableSeats] = useState("4");
  const [activeZoneId, setActiveZoneId] = useState(initialZones[0]?.id ?? "");
  const [filterZoneId, setFilterZoneId] = useState<string>("all");
  const [editingTable, setEditingTable] = useState<FloorTable | null>(null);
  const [editTableNumber, setEditTableNumber] = useState("");
  const [editTableSeats, setEditTableSeats] = useState("");
  const [editTableZoneId, setEditTableZoneId] = useState("");
  const [editingZone, setEditingZone] = useState<FloorZone | null>(null);
  const [editZoneName, setEditZoneName] = useState("");
  const [pending, startTransition] = useTransition();
  const confirm = useConfirm();

  function nextNumberFor(zoneList: FloorZone[], zoneId: string): string {
    const zone = zoneList.find((z) => z.id === zoneId);
    if (!zone || zone.tables.length === 0) return "1";
    return String(Math.max(...zone.tables.map((t) => t.number)) + 1);
  }

  const [tableNumber, setTableNumber] = useState(() =>
    nextNumberFor(initialZones, initialZones[0]?.id ?? ""),
  );

  const totalTables = useMemo(
    () => zones.reduce((n, z) => n + z.tables.length, 0),
    [zones],
  );

  const visibleZones = useMemo(() => {
    if (filterZoneId === "all") return zones;
    return zones.filter((z) => z.id === filterZoneId);
  }, [zones, filterZoneId]);

  function openEditTable(zoneId: string, table: FloorZone["tables"][number]) {
    setEditingTable({ ...table, zoneId });
    setEditTableNumber(String(table.number));
    setEditTableSeats(String(table.seats));
    setEditTableZoneId(zoneId);
  }

  function openEditZone(zone: FloorZone) {
    setEditingZone(zone);
    setEditZoneName(zone.name);
  }

  function addZone() {
    const name = zoneName.trim();
    if (!name) return;
    startTransition(async () => {
      try {
        const created = await createZoneAction({ name });
        setZones((prev) => [
          ...prev,
          { id: created.id, name: created.name, tables: [] },
        ]);
        setActiveZoneId(created.id);
        setFilterZoneId(created.id);
        setZoneName("");
        toast.success(fr.common.save);
      } catch {
        toast.error(fr.common.error);
      }
    });
  }

  function addTable() {
    const number = Number.parseInt(tableNumber, 10);
    const seats = Number.parseInt(tableSeats, 10) || 4;
    if (!Number.isFinite(number) || number < 1 || !activeZoneId) return;
    startTransition(async () => {
      try {
        const created = await createTableAction({
          zoneId: activeZoneId,
          number,
          seats,
        });
        setZones((prev) =>
          prev.map((z) =>
            z.id === activeZoneId
              ? {
                  ...z,
                  tables: [
                    ...z.tables,
                    {
                      id: created.id,
                      number: created.number,
                      seats: created.seats,
                    },
                  ].sort((a, b) => a.number - b.number),
                }
              : z,
          ),
        );
        setTableNumber(String(created.number + 1));
        toast.success(fr.common.save);
      } catch {
        toast.error(fr.common.error);
      }
    });
  }

  function saveEditTable() {
    if (!editingTable) return;
    const number = Number.parseInt(editTableNumber, 10);
    const seats = Number.parseInt(editTableSeats, 10);
    if (
      !Number.isFinite(number) ||
      number < 1 ||
      !Number.isFinite(seats) ||
      seats < 1 ||
      !editTableZoneId
    ) {
      return;
    }
    const tableId = editingTable.id;
    const fromZoneId = editingTable.zoneId;
    startTransition(async () => {
      try {
        const updated = await updateTableAction({
          id: tableId,
          number,
          seats,
          zoneId: editTableZoneId,
        });
        setZones((prev) => {
          const without = prev.map((z) => ({
            ...z,
            tables: z.tables.filter((t) => t.id !== tableId),
          }));
          const next = without.map((z) =>
            z.id === updated.zoneId
              ? {
                  ...z,
                  tables: [
                    ...z.tables,
                    {
                      id: updated.id,
                      number: updated.number,
                      seats: updated.seats,
                    },
                  ].sort((a, b) => a.number - b.number),
                }
              : z,
          );
          if (fromZoneId === activeZoneId || updated.zoneId === activeZoneId) {
            setTableNumber(nextNumberFor(next, activeZoneId));
          }
          return next;
        });
        setEditingTable(null);
        toast.success(fr.common.save);
      } catch {
        toast.error(fr.common.error);
      }
    });
  }

  function saveEditZone() {
    if (!editingZone) return;
    const name = editZoneName.trim();
    if (!name) return;
    const zoneId = editingZone.id;
    startTransition(async () => {
      try {
        const updated = await updateZoneAction({ id: zoneId, name });
        setZones((prev) =>
          prev.map((z) => (z.id === zoneId ? { ...z, name: updated.name } : z)),
        );
        setEditingZone(null);
        toast.success(fr.common.save);
      } catch {
        toast.error(fr.common.error);
      }
    });
  }

  async function removeTable(
    zoneId: string,
    table: FloorZone["tables"][number],
  ) {
    const ok = await confirm({
      title: fr.salle.deleteTable,
      description: fr.salle.deleteTableConfirm.replace(
        "{n}",
        String(table.number),
      ),
      confirmLabel: fr.common.delete,
      tone: "danger",
    });
    if (!ok) return;
    startTransition(async () => {
      try {
        await softDeleteTableAction({ id: table.id });
        setZones((prev) =>
          prev.map((zone) =>
            zone.id === zoneId
              ? {
                  ...zone,
                  tables: zone.tables.filter((x) => x.id !== table.id),
                }
              : zone,
          ),
        );
        if (editingTable?.id === table.id) setEditingTable(null);
        toast.success(fr.common.delete);
      } catch {
        toast.error(fr.common.error);
      }
    });
  }

  async function removeZone(zone: FloorZone) {
    const ok = await confirm({
      title: fr.salle.deleteZone,
      description: fr.salle.deleteZoneConfirm.replace("{name}", zone.name),
      confirmLabel: fr.common.delete,
      tone: "danger",
    });
    if (!ok) return;
    startTransition(async () => {
      try {
        await softDeleteZoneAction({ id: zone.id });
        setZones((prev) => {
          const next = prev.filter((x) => x.id !== zone.id);
          setActiveZoneId((cur) =>
            cur === zone.id ? (next[0]?.id ?? "") : cur,
          );
          setFilterZoneId((cur) => (cur === zone.id ? "all" : cur));
          return next;
        });
        if (editingZone?.id === zone.id) setEditingZone(null);
        toast.success(fr.common.delete);
      } catch {
        toast.error(fr.common.error);
      }
    });
  }

  return (
    <Tabs defaultValue="plan" className="w-full">
      <TabsList className="grid w-full max-w-md grid-cols-2">
        <TabsTrigger value="plan">
          {fr.salle.floorPlan}
          <span className="text-muted-foreground ml-1 tabular-nums">
            ({totalTables})
          </span>
        </TabsTrigger>
        <TabsTrigger value="zones">
          {fr.catalog.zones}
          <span className="text-muted-foreground ml-1 tabular-nums">
            ({zones.length})
          </span>
        </TabsTrigger>
      </TabsList>

      <TabsContent value="plan" className="space-y-4 pt-4">
        <div
          className="flex flex-wrap gap-2"
          role="group"
          aria-label={fr.catalog.zones}
        >
          <Button
            type="button"
            size="sm"
            variant={filterZoneId === "all" ? "default" : "outline"}
            onClick={() => {
              setFilterZoneId("all");
            }}
          >
            {fr.salle.allZones}
          </Button>
          {zones.map((z) => (
            <Button
              key={z.id}
              type="button"
              size="sm"
              variant={filterZoneId === z.id ? "default" : "outline"}
              onClick={() => {
                setFilterZoneId(z.id);
                setActiveZoneId(z.id);
                setTableNumber(nextNumberFor(zones, z.id));
              }}
            >
              {z.name}
              <span className="ml-1.5 opacity-70 tabular-nums">
                {z.tables.length}
              </span>
            </Button>
          ))}
        </div>

        <form
          className="border-border bg-muted/20 grid gap-3 rounded-xl border p-4 sm:grid-cols-[minmax(0,1fr)_6rem_6rem_auto] sm:items-end"
          onSubmit={(e) => {
            e.preventDefault();
            addTable();
          }}
        >
          <p className="text-muted-foreground sm:col-span-4 text-sm font-medium">
            {fr.salle.newTable}
          </p>
          <div className="space-y-1">
            <Label htmlFor="zone-select">{fr.catalog.zones}</Label>
            <select
              id="zone-select"
              className="border-input bg-background h-9 w-full rounded-md border px-3 text-sm"
              value={activeZoneId}
              disabled={zones.length === 0}
              onChange={(e) => {
                const id = e.target.value;
                setActiveZoneId(id);
                setTableNumber(nextNumberFor(zones, id));
              }}
            >
              {zones.length === 0 ? (
                <option value="">{fr.salle.noZones}</option>
              ) : (
                zones.map((z) => (
                  <option key={z.id} value={z.id}>
                    {z.name}
                  </option>
                ))
              )}
            </select>
          </div>
          <div className="space-y-1">
            <Label htmlFor="num">{fr.salle.tableNumber}</Label>
            <Input
              id="num"
              inputMode="numeric"
              value={tableNumber}
              onChange={(e) => {
                setTableNumber(e.target.value);
              }}
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor="seats">{fr.salle.seats}</Label>
            <Input
              id="seats"
              inputMode="numeric"
              value={tableSeats}
              onChange={(e) => {
                setTableSeats(e.target.value);
              }}
            />
          </div>
          <Button type="submit" disabled={pending || zones.length === 0}>
            <Plus className="size-4" aria-hidden />
            {fr.common.add}
          </Button>
        </form>

        {zones.length === 0 ? (
          <p className="text-muted-foreground py-10 text-center text-sm">
            {fr.salle.noZones}
          </p>
        ) : (
          <div className="space-y-6">
            {visibleZones.map((z) => (
              <section key={z.id} className="space-y-3">
                <div className="flex items-baseline justify-between gap-2">
                  <h2 className="text-sm font-semibold tracking-tight">
                    {z.name}
                  </h2>
                  <p className="text-muted-foreground text-xs tabular-nums">
                    {fr.salle.tableCount.replace(
                      "{n}",
                      String(z.tables.length),
                    )}
                  </p>
                </div>
                {z.tables.length === 0 ? (
                  <p className="text-muted-foreground border-border rounded-xl border border-dashed py-8 text-center text-sm">
                    {fr.salle.noTables}
                  </p>
                ) : (
                  <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
                    {z.tables.map((t) => (
                      <li key={t.id}>
                        <div
                          className={cn(
                            "border-border bg-card flex min-h-[5.5rem] flex-col justify-between rounded-xl border p-3 shadow-sm",
                          )}
                        >
                          <div className="flex items-start justify-between gap-1">
                            <span className="text-xl font-semibold tabular-nums">
                              T{t.number}
                            </span>
                            <div className="flex shrink-0 gap-0.5">
                              <Button
                                type="button"
                                variant="ghost"
                                size="icon"
                                className="size-8"
                                disabled={pending}
                                aria-label={`${fr.common.edit} T${t.number}`}
                                onClick={() => {
                                  openEditTable(z.id, t);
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
                                aria-label={`${fr.common.delete} T${t.number}`}
                                onClick={() => {
                                  void removeTable(z.id, t);
                                }}
                              >
                                <Trash2 className="size-3.5" />
                              </Button>
                            </div>
                          </div>
                          <p className="text-muted-foreground flex items-center gap-1.5 text-xs">
                            <Armchair className="size-3.5" aria-hidden />
                            {fr.salle.seatsShort.replace(
                              "{n}",
                              String(t.seats),
                            )}
                          </p>
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            ))}
          </div>
        )}
      </TabsContent>

      <TabsContent value="zones" className="space-y-4 pt-4">
        <form
          className="border-border bg-muted/20 flex flex-wrap items-end gap-3 rounded-xl border p-4"
          onSubmit={(e) => {
            e.preventDefault();
            addZone();
          }}
        >
          <p className="text-muted-foreground w-full text-sm font-medium">
            {fr.salle.newZone}
          </p>
          <div className="min-w-[12rem] flex-1 space-y-1">
            <Label htmlFor="zone">{fr.salle.zoneName}</Label>
            <Input
              id="zone"
              value={zoneName}
              onChange={(e) => {
                setZoneName(e.target.value);
              }}
            />
          </div>
          <Button type="submit" disabled={pending}>
            <Plus className="size-4" aria-hidden />
            {fr.common.add}
          </Button>
        </form>

        {zones.length === 0 ? (
          <p className="text-muted-foreground py-10 text-center text-sm">
            {fr.salle.noZones}
          </p>
        ) : (
          <ul className="divide-border divide-y rounded-xl border">
            {zones.map((z) => (
              <li
                key={z.id}
                className="flex items-center justify-between gap-3 px-4 py-3"
              >
                <div className="min-w-0">
                  <p className="truncate font-medium">{z.name}</p>
                  <p className="text-muted-foreground text-xs tabular-nums">
                    {fr.salle.tableCount.replace(
                      "{n}",
                      String(z.tables.length),
                    )}
                  </p>
                </div>
                <div className="flex shrink-0 gap-1">
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="size-8"
                    disabled={pending}
                    aria-label={`${fr.common.edit} ${z.name}`}
                    onClick={() => {
                      openEditZone(z);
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
                    aria-label={`${fr.common.delete} ${z.name}`}
                    onClick={() => {
                      void removeZone(z);
                    }}
                  >
                    <Trash2 className="size-3.5" />
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </TabsContent>

      <Dialog
        open={editingTable !== null}
        onOpenChange={(open) => {
          if (!open) setEditingTable(null);
        }}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{fr.salle.editTable}</DialogTitle>
          </DialogHeader>
          <div className="grid gap-3 py-2">
            <div className="space-y-1">
              <Label htmlFor="edit-table-zone">{fr.catalog.zones}</Label>
              <select
                id="edit-table-zone"
                className="border-input bg-background h-9 w-full rounded-md border px-3 text-sm"
                value={editTableZoneId}
                onChange={(e) => {
                  setEditTableZoneId(e.target.value);
                }}
              >
                {zones.map((z) => (
                  <option key={z.id} value={z.id}>
                    {z.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1">
              <Label htmlFor="edit-table-num">{fr.salle.tableNumber}</Label>
              <Input
                id="edit-table-num"
                inputMode="numeric"
                value={editTableNumber}
                onChange={(e) => {
                  setEditTableNumber(e.target.value);
                }}
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="edit-table-seats">{fr.salle.seats}</Label>
              <Input
                id="edit-table-seats"
                inputMode="numeric"
                value={editTableSeats}
                onChange={(e) => {
                  setEditTableSeats(e.target.value);
                }}
              />
            </div>
          </div>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                setEditingTable(null);
              }}
            >
              {fr.common.cancel}
            </Button>
            <Button type="button" disabled={pending} onClick={saveEditTable}>
              {fr.common.save}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog
        open={editingZone !== null}
        onOpenChange={(open) => {
          if (!open) setEditingZone(null);
        }}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{fr.salle.editZone}</DialogTitle>
          </DialogHeader>
          <div className="space-y-1 py-2">
            <Label htmlFor="edit-zone-name">{fr.salle.zoneName}</Label>
            <Input
              id="edit-zone-name"
              value={editZoneName}
              onChange={(e) => {
                setEditZoneName(e.target.value);
              }}
            />
          </div>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                setEditingZone(null);
              }}
            >
              {fr.common.cancel}
            </Button>
            <Button type="button" disabled={pending} onClick={saveEditZone}>
              {fr.common.save}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Tabs>
  );
}
