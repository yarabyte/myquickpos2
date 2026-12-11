import { cookies } from "next/headers";
import { LoginForm } from "@/components/app/login-form";
import { prisma } from "@/lib/db";
import { fr } from "@/i18n/fr";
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
            Appareil : {device.name} ({device.kind}) — onglet PIN OK
          </p>
        ) : (
          <p className="text-destructive text-sm">
            Aucun appareil enregistré sur ce navigateur. Ouvre d’abord le lien
            d’appairage <code className="text-xs">/api/dev/device?token=…</code>{" "}
            (même hôte que cette page — localhost, 127.0.0.1 ou IP LAN), puis
            reviens ici pour le PIN.
          </p>
        )}
      </div>
      <LoginForm initialTab={device ? "pin" : "otp"} />
    </main>
  );
}
