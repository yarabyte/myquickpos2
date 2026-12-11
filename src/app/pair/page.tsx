import { PairDeviceForm } from "@/components/app/pair-device-form";

export default async function PairPage({
  searchParams,
}: {
  searchParams: Promise<{ code?: string }>;
}) {
  const params = await searchParams;
  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col justify-center gap-4 p-6">
      <h1 className="text-2xl font-semibold">Appairage appareil</h1>
      <PairDeviceForm initialCode={params.code ?? ""} />
    </main>
  );
}
