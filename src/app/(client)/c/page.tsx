import { ClientSpace } from "@/components/app/client-space";
import { loadSignedInCustomer } from "@/server/services/customer-me";
import { loadClientBranding } from "@/server/services/manifest-branding";
import { isSafeUploadFilename } from "@/server/services/upload-files";

type PageProps = {
  searchParams: Promise<{ p?: string }>;
};

function publicLogoUrl(logoUrl: string | null): string | null {
  if (!logoUrl?.startsWith("/uploads/")) {
    return null;
  }
  const filename = logoUrl.slice("/uploads/".length);
  return isSafeUploadFilename(filename) ? logoUrl : null;
}

export default async function ClientHomePage({ searchParams }: PageProps) {
  const params = await searchParams;
  const initialPhone = typeof params.p === "string" ? params.p : "";
  const [branding, initialCustomer] = await Promise.all([
    loadClientBranding(),
    loadSignedInCustomer(),
  ]);
  return (
    <ClientSpace
      initialPhone={initialPhone}
      restaurantName={branding.name}
      logoUrl={publicLogoUrl(branding.logoUrl)}
      initialCustomer={initialCustomer}
    />
  );
}
