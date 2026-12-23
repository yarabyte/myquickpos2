import { ClientSpace } from "@/components/app/client-space";
import { loadSignedInCustomer } from "@/server/services/customer-me";
import { loadClientBranding } from "@/server/services/manifest-branding";
import { publicLogoUrl } from "@/lib/public-logo";

type PageProps = {
  searchParams: Promise<{ p?: string }>;
};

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
