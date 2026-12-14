import { redirect } from "next/navigation";
import { BrandingForm } from "@/components/app/branding-form";
import { fr } from "@/i18n/fr";
import { prisma } from "@/lib/db";
import { Permission, can } from "@/lib/rbac";
import { getSessionUser } from "@/lib/session";

export default async function AdminSettingsPage() {
  const user = await getSessionUser();
  if (!user || !can(user, Permission.SETTINGS_MANAGE)) {
    redirect("/login");
  }

  const settings = await prisma.settings.upsert({
    where: { id: "default" },
    create: { id: "default" },
    update: {},
    select: {
      name: true,
      logoUrl: true,
      primary: true,
      secondary: true,
      accent: true,
      legalName: true,
      niu: true,
      rccm: true,
      address: true,
      phone: true,
      taxRegime: true,
      vatRateBps: true,
      receiptFooter: true,
    },
  });

  return (
    <main className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">
          {fr.settings.title}
        </h1>
        <p className="text-muted-foreground mt-1 text-sm">
          {fr.settings.subtitle}
        </p>
      </div>
      <BrandingForm
        initial={{
          name: settings.name,
          logoUrl: settings.logoUrl,
          primary: settings.primary,
          secondary: settings.secondary,
          accent: settings.accent,
          legalName: settings.legalName ?? "",
          niu: settings.niu ?? "",
          rccm: settings.rccm ?? "",
          address: settings.address ?? "",
          phone: settings.phone ?? "",
          taxRegime: settings.taxRegime ?? "",
          vatRateBps: settings.vatRateBps,
          receiptFooter: settings.receiptFooter ?? "",
        }}
      />
    </main>
  );
}
