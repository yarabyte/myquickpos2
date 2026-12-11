import { GiftAccept } from "@/components/app/gift-accept";

export default async function GiftPage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  return <GiftAccept token={token} />;
}
