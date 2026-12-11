import type { ReactNode } from "react";
import { redirect } from "next/navigation";
import { AdminShell } from "@/components/app/admin-shell";
import { prisma } from "@/lib/db";
import { fr } from "@/i18n/fr";
import { Permission, can } from "@/lib/rbac";
import { getSessionUser } from "@/lib/session";

const NAV = [
  { href: "/admin", perm: Permission.STATS_VIEW },
  { href: "/admin/catalogue", perm: Permission.CATALOG_MANAGE },
  { href: "/admin/salle", perm: Permission.TABLE_MANAGE },
  { href: "/admin/clients", perm: Permission.CUSTOMER_READ },
  { href: "/admin/fidelite", perm: Permission.LOYALTY_MANAGE },
  { href: "/admin/entreprises", perm: Permission.COMPANY_MANAGE },
  { href: "/admin/reservations", perm: Permission.RESERVATION_MANAGE },
  { href: "/admin/factures", perm: Permission.INVOICE_ISSUE },
  { href: "/admin/impayes", perm: Permission.INVOICE_ISSUE },
  { href: "/admin/whatsapp", perm: Permission.WHATSAPP_MANAGE },
  { href: "/admin/campagnes", perm: Permission.CAMPAIGN_SEND },
  { href: "/admin/users", perm: Permission.USER_MANAGE },
  { href: "/admin/settings", perm: Permission.SETTINGS_MANAGE },
  { href: "/admin/audit", perm: Permission.AUDIT_VIEW },
  { href: "/admin/devices", perm: Permission.DEVICE_MANAGE },
] as const;

export default async function AdminLayout({
  children,
}: {
  children: ReactNode;
}) {
  const user = await getSessionUser();
  if (!user) redirect("/login");

  const [profile, settings] = await Promise.all([
    prisma.user.findFirst({
      where: { id: user.id, deletedAt: null },
      select: { firstName: true, lastName: true },
    }),
    prisma.settings.findUnique({
      where: { id: "default" },
      select: { name: true },
    }),
  ]);

  const allowedHrefs = NAV.filter((item) => can(user, item.perm)).map(
    (item) => item.href,
  );

  const userName =
    [profile?.firstName, profile?.lastName].filter(Boolean).join(" ").trim() ||
    fr.admin.roles[user.role as keyof typeof fr.admin.roles] ||
    "Staff";

  return (
    <AdminShell
      restaurantName={settings?.name?.trim() || "MyQuickPOS"}
      userName={userName}
      userRole={user.role}
      allowedHrefs={allowedHrefs}
    >
      {children}
    </AdminShell>
  );
}
