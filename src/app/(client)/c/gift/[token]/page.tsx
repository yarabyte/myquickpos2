import { GiftAccept } from "@/components/app/gift-accept";
import { publicLogoUrl } from "@/lib/public-logo";
import { loadRestaurantChrome } from "@/server/services/manifest-branding";

export default async function GiftPage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  const chrome = await loadRestaurantChrome();
  return (
    <GiftAccept
      token={token}
      restaurantName={chrome.name}
      logoUrl={publicLogoUrl(chrome.logoUrl)}
    />
  );
}
