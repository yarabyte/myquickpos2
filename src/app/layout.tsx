import type { Metadata, Viewport } from "next";
import type { CSSProperties } from "react";
import { headers } from "next/headers";
import { ConfirmProvider } from "@/components/app/confirm-dialog";
import { RegisterPwa } from "@/components/app/register-pwa";
import { ThemeProvider } from "@/components/theme-provider";
import { Toaster } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { brandingStyleVars } from "@/lib/branding-css";
import { prisma } from "@/lib/db";
import "./globals.css";

export const metadata: Metadata = {
  title: "MyQuickPOS",
  description: "Gestion de restaurant — caisse, salle, fidélité",
  manifest: "/api/manifest",
  appleWebApp: {
    capable: true,
    title: "MyQuickPOS",
  },
  icons: {
    apple: [{ url: "/api/icons/180", sizes: "180x180", type: "image/png" }],
  },
};

/** Required for env(safe-area-inset-*) on iOS (PWA + Safari). */
export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default async function RootLayout({ children }: LayoutProps<"/">) {
  const headerStore = await headers();
  const nonce = headerStore.get("x-nonce") ?? undefined;

  let branding = {
    primary: "#18181b",
    secondary: "#f4f4f5",
    accent: "#2563eb",
  };
  try {
    const settings = await prisma.settings.findUnique({
      where: { id: "default" },
    });
    if (settings) {
      branding = {
        primary: settings.primary,
        secondary: settings.secondary,
        accent: settings.accent,
      };
    }
  } catch {
    // DB may be unavailable at build — fall back to defaults
  }

  const brandStyle = brandingStyleVars(branding) as CSSProperties;

  return (
    <html
      lang="fr"
      className="h-full antialiased"
      suppressHydrationWarning
      style={brandStyle}
    >
      <head>
        {nonce ? <meta property="csp-nonce" content={nonce} /> : null}
      </head>
      <body className="flex min-h-full flex-col">
        <ThemeProvider
          attribute="class"
          defaultTheme="system"
          enableSystem
          {...(nonce ? { nonce } : {})}
        >
          <TooltipProvider>
            <ConfirmProvider>
              <RegisterPwa />
              {children}
              <Toaster />
            </ConfirmProvider>
          </TooltipProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
