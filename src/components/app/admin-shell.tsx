"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import {
  Building2,
  ClipboardList,
  LayoutDashboard,
  LogOut,
  Megaphone,
  Menu,
  MessageCircle,
  MonitorSmartphone,
  Package,
  Receipt,
  ScrollText,
  Settings,
  Shield,
  Table2,
  Ticket,
  UserCog,
  Users,
  Wallet,
} from "lucide-react";
import { logoutAction } from "@/app/actions/auth";
import { Button } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import { fr } from "@/i18n/fr";
import { Permission, type Role } from "@/lib/rbac";
import { cn } from "@/lib/utils";

type NavItem = {
  href: string;
  label: string;
  perm: (typeof Permission)[keyof typeof Permission];
  icon: typeof LayoutDashboard;
  group: keyof typeof NAV_GROUPS;
};

const NAV_GROUPS = {
  ops: fr.admin.groupOps,
  crm: fr.admin.groupCrm,
  finance: fr.admin.groupFinance,
  comms: fr.admin.groupComms,
  system: fr.admin.groupSystem,
} as const;

const NAV: NavItem[] = [
  {
    href: "/admin",
    label: fr.admin.dashboard,
    perm: Permission.STATS_VIEW,
    icon: LayoutDashboard,
    group: "ops",
  },
  {
    href: "/admin/catalogue",
    label: fr.admin.catalog,
    perm: Permission.CATALOG_MANAGE,
    icon: Package,
    group: "ops",
  },
  {
    href: "/admin/salle",
    label: fr.admin.floor,
    perm: Permission.TABLE_MANAGE,
    icon: Table2,
    group: "ops",
  },
  {
    href: "/admin/clients",
    label: fr.admin.customers,
    perm: Permission.CUSTOMER_READ,
    icon: Users,
    group: "crm",
  },
  {
    href: "/admin/fidelite",
    label: fr.admin.loyalty,
    perm: Permission.LOYALTY_MANAGE,
    icon: Ticket,
    group: "crm",
  },
  {
    href: "/admin/entreprises",
    label: fr.admin.companies,
    perm: Permission.COMPANY_MANAGE,
    icon: Building2,
    group: "crm",
  },
  {
    href: "/admin/reservations",
    label: fr.admin.reservations,
    perm: Permission.RESERVATION_MANAGE,
    icon: ClipboardList,
    group: "crm",
  },
  {
    href: "/admin/factures",
    label: fr.admin.invoices,
    perm: Permission.INVOICE_ISSUE,
    icon: Receipt,
    group: "finance",
  },
  {
    href: "/admin/impayes",
    label: fr.admin.aging,
    perm: Permission.INVOICE_ISSUE,
    icon: Wallet,
    group: "finance",
  },
  {
    href: "/admin/whatsapp",
    label: fr.admin.whatsapp,
    perm: Permission.WHATSAPP_MANAGE,
    icon: MessageCircle,
    group: "comms",
  },
  {
    href: "/admin/campagnes",
    label: fr.admin.campaigns,
    perm: Permission.CAMPAIGN_SEND,
    icon: Megaphone,
    group: "comms",
  },
  {
    href: "/admin/users",
    label: fr.admin.users,
    perm: Permission.USER_MANAGE,
    icon: UserCog,
    group: "system",
  },
  {
    href: "/admin/settings",
    label: fr.admin.settings,
    perm: Permission.SETTINGS_MANAGE,
    icon: Settings,
    group: "system",
  },
  {
    href: "/admin/audit",
    label: fr.admin.audit,
    perm: Permission.AUDIT_VIEW,
    icon: ScrollText,
    group: "system",
  },
  {
    href: "/admin/devices",
    label: fr.admin.devices,
    perm: Permission.DEVICE_MANAGE,
    icon: MonitorSmartphone,
    group: "system",
  },
];

const GROUP_ORDER = ["ops", "crm", "finance", "comms", "system"] as const;

function pathIsActive(pathname: string, href: string): boolean {
  if (href === "/admin") return pathname === "/admin";
  return pathname === href || pathname.startsWith(`${href}/`);
}

type AdminShellProps = {
  restaurantName: string;
  userName: string;
  userRole: Role;
  allowedHrefs: string[];
  children: ReactNode;
};

export function AdminShell({
  restaurantName,
  userName,
  userRole,
  allowedHrefs,
  children,
}: AdminShellProps) {
  const pathname = usePathname();
  const router = useRouter();
  const [menuOpen, setMenuOpen] = useState(false);
  const [pending, startTransition] = useTransition();

  const allowed = new Set(allowedHrefs);
  const links = NAV.filter((item) => allowed.has(item.href));

  const grouped = GROUP_ORDER.map((group) => ({
    group,
    label: NAV_GROUPS[group],
    items: links.filter((item) => item.group === group),
  })).filter((g) => g.items.length > 0);

  const roleLabel =
    fr.admin.roles[userRole as keyof typeof fr.admin.roles] ?? userRole;

  function logout() {
    startTransition(async () => {
      await logoutAction();
      router.replace("/login");
      router.refresh();
    });
  }

  const nav = (
    <nav className="flex flex-col gap-5" aria-label={fr.admin.nav}>
      {grouped.map((section) => (
        <div key={section.group} className="space-y-1">
          <p className="text-muted-foreground px-3 text-[11px] font-medium tracking-wide uppercase">
            {section.label}
          </p>
          <ul className="space-y-0.5">
            {section.items.map((item) => {
              const Icon = item.icon;
              const active = pathIsActive(pathname, item.href);
              return (
                <li key={item.href}>
                  <Link
                    href={item.href}
                    onClick={() => {
                      setMenuOpen(false);
                    }}
                    className={cn(
                      "flex items-center gap-2.5 rounded-md px-3 py-2 text-sm transition-colors",
                      active
                        ? "bg-primary text-primary-foreground font-medium"
                        : "text-muted-foreground hover:bg-muted hover:text-foreground",
                    )}
                    aria-current={active ? "page" : undefined}
                  >
                    <Icon className="size-4 shrink-0 opacity-80" aria-hidden />
                    <span className="truncate">{item.label}</span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </nav>
  );

  const userBlock = (
    <div className="space-y-3">
      <div className="px-1">
        <p className="truncate text-sm font-medium">{userName}</p>
        <p className="text-muted-foreground flex items-center gap-1.5 text-xs">
          <Shield className="size-3.5 shrink-0" aria-hidden />
          {roleLabel}
        </p>
      </div>
      <Button
        type="button"
        variant="outline"
        size="sm"
        className="w-full justify-start gap-2"
        disabled={pending}
        onClick={logout}
      >
        <LogOut className="size-4" aria-hidden />
        {fr.admin.logout}
      </Button>
    </div>
  );

  return (
    <div className="bg-background flex min-h-dvh">
      <aside className="border-border bg-muted/20 sticky top-0 hidden h-dvh w-60 shrink-0 flex-col border-r md:flex">
        <div className="border-border space-y-1 border-b px-4 py-4">
          <p className="truncate text-sm font-semibold tracking-tight">
            {restaurantName}
          </p>
          <p className="text-muted-foreground text-xs">{fr.admin.dashboard}</p>
        </div>
        <div className="flex-1 overflow-y-auto px-2 py-4">{nav}</div>
        <div className="border-border border-t p-3">{userBlock}</div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="border-border bg-background/95 sticky top-0 z-20 flex h-14 items-center gap-3 border-b px-3 backdrop-blur md:hidden">
          <Sheet open={menuOpen} onOpenChange={setMenuOpen}>
            <SheetTrigger asChild>
              <Button
                type="button"
                variant="outline"
                size="icon"
                aria-label={fr.admin.openMenu}
              >
                <Menu className="size-4" />
              </Button>
            </SheetTrigger>
            <SheetContent
              side="left"
              className="flex w-[min(100%,18rem)] flex-col p-0"
            >
              <SheetHeader className="border-border border-b px-4 py-4 text-left">
                <SheetTitle className="truncate text-base">
                  {restaurantName}
                </SheetTitle>
              </SheetHeader>
              <div className="flex-1 overflow-y-auto px-2 py-4">{nav}</div>
              <Separator />
              <div className="p-3">{userBlock}</div>
            </SheetContent>
          </Sheet>
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-semibold">{restaurantName}</p>
            <p className="text-muted-foreground truncate text-xs">
              {userName} · {roleLabel}
            </p>
          </div>
        </header>

        <div className="min-w-0 flex-1">
          <div className="mx-auto w-full max-w-6xl px-4 py-6 md:px-6">
            {children}
          </div>
        </div>
      </div>
    </div>
  );
}
