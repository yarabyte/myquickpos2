"use client";

import {
  KeyRound,
  LockOpen,
  MoreHorizontal,
  Plus,
  Search,
  Trash2,
  UserCheck,
  UserCog,
  UserMinus,
  UserPlus,
} from "lucide-react";
import Link from "next/link";
import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  useTransition,
} from "react";
import { toast } from "sonner";
import {
  createUserAction,
  deleteUserAction,
  listUsersAction,
  setUserPinAction,
  unlockUserAction,
  updateUserAction,
} from "@/app/actions/users";
import { useConfirm } from "@/components/app/confirm-dialog";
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
  DropdownMenuSeparator,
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
import { maskPhoneDisplay, normalizePhone } from "@/lib/phone";
import { Role, type Role as AppRole } from "@/lib/rbac";
import { cn } from "@/lib/utils";

type UserRow = Awaited<ReturnType<typeof listUsersAction>>[number];
type StatusFilter = "all" | "active" | "inactive" | "locked";

const ALL_ROLES: AppRole[] = [
  Role.WAITER,
  Role.CASHIER,
  Role.MANAGER,
  Role.ADMIN,
];

function roleLabel(role: string): string {
  return fr.admin.roles[role as keyof typeof fr.admin.roles] ?? role;
}

function roleBadgeClass(role: string): string {
  switch (role) {
    case "ADMIN":
      return "border-primary/30 bg-primary/10 text-primary";
    case "MANAGER":
      return "border-violet-500/30 bg-violet-500/10 text-violet-800 dark:text-violet-400";
    case "CASHIER":
      return "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400";
    case "WAITER":
      return "border-sky-500/30 bg-sky-500/10 text-sky-800 dark:text-sky-400";
    default:
      return "";
  }
}

function initials(firstName: string, lastName: string): string {
  const a = firstName.trim().charAt(0);
  const b = lastName.trim().charAt(0);
  return `${a}${b}`.toUpperCase() || "?";
}

function isLocked(u: UserRow): boolean {
  return (
    u.lockedUntil != null && new Date(u.lockedUntil).getTime() > Date.now()
  );
}

function mapError(err: unknown): string {
  const msg =
    typeof err === "string"
      ? err
      : err instanceof Error
        ? err.message
        : String(err);
  if (msg.includes("INVALID_PHONE")) return fr.users.errorPhoneInvalid;
  if (msg.includes("PHONE_TAKEN") || msg.includes("PHONE")) {
    return fr.users.errorPhoneTaken;
  }
  if (msg.includes("LAST_ADMIN")) return fr.users.errorLastAdmin;
  if (msg.includes("CANNOT_DELETE_SELF")) return fr.users.errorDeleteSelf;
  if (msg.includes("CANNOT_DISABLE_SELF")) return fr.users.errorSelf;
  if (msg.includes("FORBIDDEN_ROLE")) return fr.users.errorForbidden;
  if (msg.includes("INVALID_PIN")) return fr.users.errorPin;
  if (msg.includes("BAD_REQUEST")) return fr.users.errorInvalid;
  if (msg.includes("NOT_FOUND")) return fr.users.errorNotFound;
  if (msg.includes("UNAUTHORIZED")) return fr.users.errorSession;
  if (msg.includes("FORBIDDEN")) return fr.users.errorDenied;
  return fr.common.error;
}

function isActionFailure(
  result: unknown,
): result is { ok: false; reason: string } {
  if (typeof result !== "object" || result === null) return false;
  if (!("ok" in result) || !("reason" in result)) return false;
  return result.ok === false && typeof result.reason === "string";
}

function assignableRoles(actorRole: AppRole): AppRole[] {
  if (actorRole === Role.ADMIN) return ALL_ROLES;
  if (actorRole === Role.MANAGER) {
    return [Role.WAITER, Role.CASHIER, Role.MANAGER];
  }
  return [];
}

export function UsersAdmin({
  actorId,
  actorRole,
}: {
  actorId: string;
  actorRole: AppRole;
}) {
  const confirm = useConfirm();
  const [rows, setRows] = useState<UserRow[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [pending, startTransition] = useTransition();
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [showCreate, setShowCreate] = useState(false);
  const [editUser, setEditUser] = useState<UserRow | null>(null);
  const [pinUser, setPinUser] = useState<UserRow | null>(null);
  const [pinValue, setPinValue] = useState("");

  const roles = assignableRoles(actorRole);

  const [form, setForm] = useState({
    firstName: "",
    lastName: "",
    phone: "",
    role: (roles[0] ?? Role.WAITER) as AppRole,
    pin: "",
  });

  const [editForm, setEditForm] = useState({
    firstName: "",
    lastName: "",
    phone: "",
    role: Role.WAITER as AppRole,
  });

  const reload = useCallback(() => {
    startTransition(async () => {
      try {
        const list = await listUsersAction({});
        setRows(list);
      } catch {
        toast.error(fr.common.error);
      } finally {
        setLoaded(true);
      }
    });
  }, []);

  useEffect(() => {
    reload();
  }, [reload]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return rows.filter((u) => {
      if (statusFilter === "active" && !u.isActive) return false;
      if (statusFilter === "inactive" && u.isActive) return false;
      if (statusFilter === "locked" && !isLocked(u)) return false;
      if (!q) return true;
      const name = `${u.firstName} ${u.lastName}`.toLowerCase();
      return name.includes(q) || u.phone.toLowerCase().includes(q);
    });
  }, [rows, search, statusFilter]);

  const filters: Array<{ id: StatusFilter; label: string }> = [
    { id: "all", label: fr.users.filterAll },
    { id: "active", label: fr.users.filterActive },
    { id: "inactive", label: fr.users.filterInactive },
    { id: "locked", label: fr.users.filterLocked },
  ];

  function openEdit(u: UserRow) {
    setEditUser(u);
    setEditForm({
      firstName: u.firstName,
      lastName: u.lastName,
      phone: u.phone,
      role: u.role as AppRole,
    });
  }

  function openPin(u: UserRow) {
    setPinUser(u);
    setPinValue("");
  }

  async function removeUser(u: UserRow) {
    const ok = await confirm({
      title: fr.users.deleteTitle.replace(
        "{name}",
        `${u.firstName} ${u.lastName}`,
      ),
      description: fr.users.deleteDescription,
      confirmLabel: fr.users.delete,
      tone: "danger",
    });
    if (!ok) return;
    startTransition(async () => {
      try {
        const result = await deleteUserAction({ userId: u.id });
        if (isActionFailure(result)) {
          toast.error(mapError(result.reason));
          return;
        }
        toast.success(fr.users.deleted);
        reload();
      } catch (err) {
        toast.error(mapError(err));
      }
    });
  }

  async function toggleActive(u: UserRow) {
    if (u.isActive) {
      const ok = await confirm({
        title: fr.users.deactivateTitle.replace(
          "{name}",
          `${u.firstName} ${u.lastName}`,
        ),
        description: fr.users.deactivateDescription,
        confirmLabel: fr.users.deactivate,
        tone: "danger",
      });
      if (!ok) return;
    }
    startTransition(async () => {
      try {
        const result = await updateUserAction({
          userId: u.id,
          isActive: !u.isActive,
        });
        if (isActionFailure(result)) {
          toast.error(mapError(result.reason));
          return;
        }
        toast.success(fr.users.updated);
        reload();
      } catch (err) {
        toast.error(mapError(err));
      }
    });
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
            placeholder={fr.users.search}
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
            aria-label={fr.users.status}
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
                }}
              >
                {f.label}
              </button>
            ))}
          </div>
          <Button
            type="button"
            variant={showCreate ? "outline" : "default"}
            onClick={() => {
              setShowCreate((v) => !v);
            }}
          >
            <Plus className="size-4" aria-hidden />
            {showCreate ? fr.users.hideCreate : fr.users.create}
          </Button>
        </div>
      </div>

      {showCreate ? (
        <form
          className="border-border bg-muted/20 grid gap-3 rounded-xl border p-4 md:grid-cols-2"
          onSubmit={(e) => {
            e.preventDefault();
            startTransition(async () => {
              const firstName = form.firstName.trim();
              const lastName = form.lastName.trim();
              const phone = normalizePhone(form.phone.trim());
              const pin = form.pin.trim();
              if (!firstName || !lastName) {
                toast.error(fr.users.errorInvalid);
                return;
              }
              if (!phone) {
                toast.error(fr.users.errorPhoneInvalid);
                return;
              }
              if (pin && !/^\d{4}$/.test(pin)) {
                toast.error(fr.users.errorPin);
                return;
              }
              try {
                const result = await createUserAction({
                  firstName,
                  lastName,
                  phone,
                  role: form.role,
                  ...(pin ? { pin } : {}),
                });
                if (isActionFailure(result)) {
                  toast.error(mapError(result.reason));
                  return;
                }
                toast.success(fr.users.created);
                setForm({
                  firstName: "",
                  lastName: "",
                  phone: "",
                  role: roles[0] ?? Role.WAITER,
                  pin: "",
                });
                setShowCreate(false);
                reload();
              } catch (err) {
                toast.error(mapError(err));
              }
            });
          }}
        >
          <div className="flex items-start gap-3 md:col-span-2">
            <div className="bg-muted flex size-9 shrink-0 items-center justify-center rounded-full">
              <UserPlus className="size-4" aria-hidden />
            </div>
            <div>
              <p className="text-sm font-semibold">{fr.users.create}</p>
              <p className="text-muted-foreground text-xs">
                {fr.users.emptyHint}
              </p>
            </div>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="u-fn">{fr.users.firstName}</Label>
            <Input
              id="u-fn"
              required
              value={form.firstName}
              onChange={(e) => {
                setForm((s) => ({ ...s, firstName: e.target.value }));
              }}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="u-ln">{fr.users.lastName}</Label>
            <Input
              id="u-ln"
              required
              value={form.lastName}
              onChange={(e) => {
                setForm((s) => ({ ...s, lastName: e.target.value }));
              }}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="u-phone">{fr.users.phone}</Label>
            <Input
              id="u-phone"
              required
              placeholder="+237 6XX XX XX XX"
              value={form.phone}
              onChange={(e) => {
                setForm((s) => ({ ...s, phone: e.target.value }));
              }}
            />
            <p className="text-muted-foreground text-xs">
              {fr.users.phoneHint}
            </p>
          </div>
          <div className="space-y-1.5">
            <Label>{fr.users.role}</Label>
            <Select
              value={form.role}
              onValueChange={(v) => {
                setForm((s) => ({ ...s, role: v as AppRole }));
              }}
            >
              <SelectTrigger className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {roles.map((r) => (
                  <SelectItem key={r} value={r}>
                    {roleLabel(r)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5 md:col-span-2">
            <Label htmlFor="u-pin">{fr.users.pinOptional}</Label>
            <Input
              id="u-pin"
              inputMode="numeric"
              autoComplete="new-password"
              value={form.pin}
              maxLength={4}
              onChange={(e) => {
                const pin = e.target.value.replace(/\D/g, "").slice(0, 4);
                setForm((s) => ({ ...s, pin }));
              }}
            />
            <p className="text-muted-foreground text-xs">{fr.users.pinHint}</p>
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
              <UserPlus className="size-4" aria-hidden />
              {fr.users.create}
            </Button>
          </div>
        </form>
      ) : null}

      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-muted-foreground text-sm tabular-nums">
          {fr.users.userCount.replace("{n}", String(filtered.length))}
        </p>
        <Link
          href="/admin/devices"
          className="text-muted-foreground hover:text-foreground text-sm underline-offset-4 hover:underline"
        >
          {fr.users.openDevices}
        </Link>
      </div>

      {!loaded ? (
        <div className="space-y-2">
          <Skeleton className="h-14 w-full rounded-lg" />
          <Skeleton className="h-14 w-full rounded-lg" />
          <Skeleton className="h-14 w-full rounded-lg" />
        </div>
      ) : filtered.length === 0 ? (
        <div className="border-border flex flex-col items-center justify-center gap-2 rounded-xl border border-dashed px-4 py-14 text-center">
          <UserCog
            className="text-muted-foreground size-8 opacity-60"
            aria-hidden
          />
          <p className="text-sm font-medium">{fr.users.empty}</p>
          <p className="text-muted-foreground max-w-sm text-sm">
            {fr.users.emptyHint}
          </p>
          <Button
            type="button"
            className="mt-2"
            onClick={() => {
              setShowCreate(true);
            }}
          >
            <Plus className="size-4" aria-hidden />
            {fr.users.create}
          </Button>
        </div>
      ) : (
        <div className="border-border overflow-hidden rounded-xl border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{fr.users.firstName}</TableHead>
                <TableHead className="hidden sm:table-cell">
                  {fr.users.phone}
                </TableHead>
                <TableHead>{fr.users.role}</TableHead>
                <TableHead className="hidden md:table-cell">
                  {fr.users.status}
                </TableHead>
                <TableHead className="w-[1%] whitespace-nowrap">
                  <span className="sr-only">{fr.users.actions}</span>
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {filtered.map((u) => {
                const locked = isLocked(u);
                const fullName = `${u.firstName} ${u.lastName}`.trim();
                return (
                  <TableRow
                    key={u.id}
                    className={cn("group", !u.isActive && "opacity-70")}
                  >
                    <TableCell>
                      <div className="flex items-center gap-3">
                        <div
                          className={cn(
                            "flex size-9 shrink-0 items-center justify-center rounded-full text-xs font-semibold",
                            u.isActive
                              ? "bg-primary/10 text-primary"
                              : "bg-muted text-muted-foreground",
                          )}
                          aria-hidden
                        >
                          {initials(u.firstName, u.lastName)}
                        </div>
                        <div className="min-w-0">
                          <p className="truncate font-medium">
                            {fullName}
                            {u.id === actorId ? (
                              <Badge
                                variant="outline"
                                className="ml-2 align-middle font-normal"
                              >
                                {fr.users.you}
                              </Badge>
                            ) : null}
                          </p>
                          <p className="text-muted-foreground mt-0.5 font-mono text-xs sm:hidden">
                            {maskPhoneDisplay(u.phone)}
                          </p>
                          <div className="mt-1 flex flex-wrap gap-1 md:hidden">
                            <Badge
                              variant="outline"
                              className={
                                u.isActive
                                  ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400"
                                  : ""
                              }
                            >
                              {u.isActive ? fr.users.active : fr.users.inactive}
                            </Badge>
                            {locked ? (
                              <Badge
                                variant="outline"
                                className="border-destructive/30 bg-destructive/10 text-destructive"
                              >
                                {fr.users.locked}
                              </Badge>
                            ) : null}
                          </div>
                        </div>
                      </div>
                    </TableCell>
                    <TableCell className="text-muted-foreground hidden font-mono text-xs tabular-nums sm:table-cell">
                      {maskPhoneDisplay(u.phone)}
                    </TableCell>
                    <TableCell>
                      <Badge
                        variant="outline"
                        className={roleBadgeClass(u.role)}
                      >
                        {roleLabel(u.role)}
                      </Badge>
                    </TableCell>
                    <TableCell className="hidden md:table-cell">
                      <div className="flex flex-wrap gap-1">
                        <Badge
                          variant="outline"
                          className={
                            u.isActive
                              ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400"
                              : "border-border bg-muted text-muted-foreground"
                          }
                        >
                          {u.isActive ? fr.users.active : fr.users.inactive}
                        </Badge>
                        {locked ? (
                          <Badge
                            variant="outline"
                            className="border-destructive/30 bg-destructive/10 text-destructive"
                          >
                            {fr.users.locked}
                          </Badge>
                        ) : null}
                        <Badge variant="outline" className="font-normal">
                          {u.hasPin ? fr.users.hasPin : fr.users.noPin}
                        </Badge>
                      </div>
                    </TableCell>
                    <TableCell>
                      <div className="flex items-center justify-end gap-1">
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          className="hidden sm:inline-flex"
                          disabled={pending}
                          onClick={() => {
                            openEdit(u);
                          }}
                        >
                          {fr.users.edit}
                        </Button>
                        <DropdownMenu>
                          <DropdownMenuTrigger asChild>
                            <Button
                              type="button"
                              size="icon"
                              variant="ghost"
                              className="size-8"
                              aria-label={fr.users.moreActions}
                              disabled={pending}
                            >
                              <MoreHorizontal className="size-4" />
                            </Button>
                          </DropdownMenuTrigger>
                          <DropdownMenuContent align="end">
                            <DropdownMenuItem
                              className="sm:hidden"
                              onClick={() => {
                                openEdit(u);
                              }}
                            >
                              {fr.users.edit}
                            </DropdownMenuItem>
                            <DropdownMenuItem
                              onClick={() => {
                                openPin(u);
                              }}
                            >
                              <KeyRound className="size-4" aria-hidden />
                              {fr.users.setPin}
                            </DropdownMenuItem>
                            {locked ? (
                              <DropdownMenuItem
                                onClick={() => {
                                  startTransition(async () => {
                                    try {
                                      const result = await unlockUserAction({
                                        userId: u.id,
                                      });
                                      if (isActionFailure(result)) {
                                        toast.error(mapError(result.reason));
                                        return;
                                      }
                                      toast.success(fr.users.unlocked);
                                      reload();
                                    } catch (err) {
                                      toast.error(mapError(err));
                                    }
                                  });
                                }}
                              >
                                <LockOpen className="size-4" aria-hidden />
                                {fr.users.unlock}
                              </DropdownMenuItem>
                            ) : null}
                            <DropdownMenuSeparator />
                            <DropdownMenuItem
                              disabled={u.isActive && u.id === actorId}
                              onClick={() => {
                                void toggleActive(u);
                              }}
                            >
                              {u.isActive ? (
                                <>
                                  <UserMinus className="size-4" aria-hidden />
                                  {fr.users.deactivate}
                                </>
                              ) : (
                                <>
                                  <UserCheck className="size-4" aria-hidden />
                                  {fr.users.activate}
                                </>
                              )}
                            </DropdownMenuItem>
                            <DropdownMenuItem
                              variant="destructive"
                              disabled={u.id === actorId}
                              onClick={() => {
                                void removeUser(u);
                              }}
                            >
                              <Trash2 className="size-4" aria-hidden />
                              {fr.users.delete}
                            </DropdownMenuItem>
                          </DropdownMenuContent>
                        </DropdownMenu>
                      </div>
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </div>
      )}

      <Dialog
        open={editUser !== null}
        onOpenChange={(open) => {
          if (!open) setEditUser(null);
        }}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>
              {fr.users.editTitle.replace(
                "{name}",
                editUser ? `${editUser.firstName} ${editUser.lastName}` : "",
              )}
            </DialogTitle>
            <DialogDescription>{fr.users.subtitle}</DialogDescription>
          </DialogHeader>
          <div className="grid gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="edit-fn">{fr.users.firstName}</Label>
              <Input
                id="edit-fn"
                value={editForm.firstName}
                onChange={(e) => {
                  setEditForm((s) => ({ ...s, firstName: e.target.value }));
                }}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="edit-ln">{fr.users.lastName}</Label>
              <Input
                id="edit-ln"
                value={editForm.lastName}
                onChange={(e) => {
                  setEditForm((s) => ({ ...s, lastName: e.target.value }));
                }}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="edit-phone">{fr.users.phone}</Label>
              <Input
                id="edit-phone"
                required
                placeholder="+237 6XX XX XX XX"
                value={editForm.phone}
                onChange={(e) => {
                  setEditForm((s) => ({ ...s, phone: e.target.value }));
                }}
              />
            </div>
            <div className="space-y-1.5">
              <Label>{fr.users.role}</Label>
              <Select
                value={editForm.role}
                onValueChange={(v) => {
                  setEditForm((s) => ({ ...s, role: v as AppRole }));
                }}
              >
                <SelectTrigger className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {roles.map((r) => (
                    <SelectItem key={r} value={r}>
                      {roleLabel(r)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                setEditUser(null);
              }}
            >
              {fr.common.cancel}
            </Button>
            <Button
              type="button"
              disabled={pending || !editUser || !editForm.phone.trim()}
              onClick={() => {
                if (!editUser) return;
                const phone = normalizePhone(editForm.phone.trim());
                if (
                  !phone ||
                  !editForm.firstName.trim() ||
                  !editForm.lastName.trim()
                ) {
                  toast.error(
                    phone ? fr.users.errorInvalid : fr.users.errorPhoneInvalid,
                  );
                  return;
                }
                startTransition(async () => {
                  try {
                    const result = await updateUserAction({
                      userId: editUser.id,
                      firstName: editForm.firstName.trim(),
                      lastName: editForm.lastName.trim(),
                      phone,
                      role: editForm.role,
                    });
                    if (isActionFailure(result)) {
                      toast.error(mapError(result.reason));
                      return;
                    }
                    toast.success(fr.users.updated);
                    setEditUser(null);
                    reload();
                  } catch (err) {
                    toast.error(mapError(err));
                  }
                });
              }}
            >
              {fr.users.save}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog
        open={pinUser !== null}
        onOpenChange={(open) => {
          if (!open) {
            setPinUser(null);
            setPinValue("");
          }
        }}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>
              {fr.users.setPinTitle.replace(
                "{name}",
                pinUser ? `${pinUser.firstName} ${pinUser.lastName}` : "",
              )}
            </DialogTitle>
            <DialogDescription>{fr.users.pinHint}</DialogDescription>
          </DialogHeader>
          <div className="space-y-1.5">
            <Label htmlFor="pin-dialog">{fr.users.pin}</Label>
            <Input
              id="pin-dialog"
              inputMode="numeric"
              autoComplete="new-password"
              value={pinValue}
              onChange={(e) => {
                setPinValue(e.target.value.replace(/\D/g, "").slice(0, 4));
              }}
              maxLength={4}
            />
          </div>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                setPinUser(null);
                setPinValue("");
              }}
            >
              {fr.common.cancel}
            </Button>
            <Button
              type="button"
              disabled={pending || !pinUser || !/^\d{4}$/.test(pinValue)}
              onClick={() => {
                if (!pinUser) return;
                startTransition(async () => {
                  try {
                    const result = await setUserPinAction({
                      userId: pinUser.id,
                      pin: pinValue,
                    });
                    if (isActionFailure(result)) {
                      toast.error(mapError(result.reason));
                      return;
                    }
                    toast.success(fr.users.pinSaved);
                    setPinUser(null);
                    setPinValue("");
                    reload();
                  } catch (err) {
                    toast.error(mapError(err));
                  }
                });
              }}
            >
              {fr.users.setPin}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
