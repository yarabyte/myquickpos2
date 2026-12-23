import { cookies } from "next/headers";
import Link from "next/link";
import { BrandMark } from "@/components/app/brand-mark";
import { InstallGuide } from "@/components/app/install-guide";
import { LoginForm } from "@/components/app/login-form";
import { fr } from "@/i18n/fr";
import { prisma } from "@/lib/db";
import { deviceKindLabel } from "@/lib/device-kind";
import { publicLogoUrl } from "@/lib/public-logo";
import { loadRestaurantChrome } from "@/server/services/manifest-branding";
import { DEVICE_COOKIE, resolveDeviceByToken } from "@/server/services/devices";

export default async function LoginPage() {
  const jar = await cookies();
  const token = jar.get(DEVICE_COOKIE)?.value;
  const [device, chrome] = await Promise.all([
    token ? resolveDeviceByToken(prisma, token) : Promise.resolve(null),
    loadRestaurantChrome(),
  ]);
  const logoUrl = publicLogoUrl(chrome.logoUrl);

  return (
    <main className="public-home bg-secondary text-secondary-foreground flex min-h-dvh flex-col items-center justify-center gap-6 p-6">
      <div className="flex w-full max-w-md flex-col items-center gap-3 text-center">
        <BrandMark name={chrome.name} logoUrl={logoUrl} size="md" />
        <p className="text-base font-semibold tracking-tight">{chrome.name}</p>
        <div className="space-y-1">
          <h1 className="text-3xl font-semibold tracking-tight">
            {fr.login.title}
          </h1>
          <p className="text-muted-foreground text-sm">{fr.login.subtitle}</p>
        </div>
        {device ? (
          <p className="text-success text-sm">
            Appareil : {device.name} ({deviceKindLabel(device.kind)}) — onglet
            PIN OK
          </p>
        ) : process.env.NODE_ENV === "production" ? (
          <p className="text-muted-foreground text-sm">{fr.login.noDevice}</p>
        ) : (
          <p className="text-destructive text-sm">{fr.login.noDeviceDev}</p>
        )}
      </div>
      <div className="w-full max-w-md">
        <InstallGuide pathLabel={fr.login.title} />
      </div>
      <div className="bg-background text-foreground w-full max-w-md rounded-3xl p-5 shadow-sm ring-1 ring-border/60">
        <LoginForm initialTab={device ? "pin" : "otp"} />
      </div>
      <Link
        href="/"
        className="text-muted-foreground hover:text-foreground inline-flex min-h-12 items-center text-sm underline-offset-4 hover:underline"
      >
        {fr.client.backHome}
      </Link>
    </main>
  );
}
