import { CompanyDetailAdmin } from "@/app/(admin)/admin/entreprises/[id]/company-detail-admin";

export default async function CompanyDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return (
    <main>
      <CompanyDetailAdmin companyId={id} />
    </main>
  );
}
