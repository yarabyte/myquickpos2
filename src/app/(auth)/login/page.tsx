import { cookies } from "next/headers";
import { InstallGuide } from "@/components/app/install-guide";
import { LoginForm } from "@/components/app/login-form";
import { prisma } from "@/lib/db";
import { fr } from "@/i18n/fr";
import { deviceKindLabel } from "@/lib/device-kind";
import { DEVICE_COOKIE, resolveDeviceByToken } from "@/server/services/devices";

export default async function LoginPage() {
  const jar = await cookies();
  const token = jar.get(DEVICE_COOKIE)?.value;
  const device = token ? await resolveDeviceByToken(prisma, token) : null;

  return (
    <main className="flex min-h-dvh flex-col items-center justify-center gap-6 p-6">
      <div className="w-full max-w-md space-y-2 text-center">
        <h1 className="text-3xl font-semibold tracking-tight">{fr.appName}</h1>
        <p className="text-muted-foreground text-sm">{fr.login.title}</p>
        {device ? (
          <p className="text-sm text-emerald-700">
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
      <LoginForm initialTab={device ? "pin" : "otp"} />
    </main>
  );
}
