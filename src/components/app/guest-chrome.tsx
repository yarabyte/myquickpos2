import Link from "next/link";
import type { ReactNode } from "react";
import { BrandMark } from "@/components/app/brand-mark";
import { fr } from "@/i18n/fr";

type GuestChromeProps = {
  name: string;
  logoUrl: string | null;
  children: ReactNode;
};

export function GuestChrome({ name, logoUrl, children }: GuestChromeProps) {
  return (
    <div className="mx-auto flex w-full max-w-md flex-1 flex-col px-4 pt-4 pb-[max(1.25rem,env(safe-area-inset-bottom))] sm:px-6">
      <header className="mb-5 flex items-center justify-between gap-3">
        <Link href="/" className="flex min-w-0 items-center gap-3">
          <BrandMark name={name} logoUrl={logoUrl} size="sm" />
          <p className="truncate text-base font-semibold tracking-tight">
            {name}
          </p>
        </Link>
        <Link
          href="/c"
          className="text-muted-foreground hover:text-foreground inline-flex min-h-12 shrink-0 items-center text-sm underline-offset-4 hover:underline"
        >
          {fr.client.title}
        </Link>
      </header>
      {children}
    </div>
  );
}
