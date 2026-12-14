import { CustomerDetailAdmin } from "@/app/(admin)/admin/clients/[id]/customer-detail-admin";

export default async function AdminClientDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return (
    <main>
      <CustomerDetailAdmin customerId={id} />
    </main>
  );
}
