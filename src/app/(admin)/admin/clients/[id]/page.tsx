import { CustomerDetailAdmin } from "@/app/(admin)/admin/clients/[id]/customer-detail-admin";
import { prisma } from "@/lib/db";
import { logger } from "@/lib/logger";
import { Permission, can } from "@/lib/rbac";
import { getSessionUser } from "@/lib/session";
import { getCustomerAdminDetail } from "@/server/services/customers";
import { redirect } from "next/navigation";

type DetailState =
  | {
      status: "ready";
      detail: Awaited<ReturnType<typeof getCustomerAdminDetail>>;
    }
  | { status: "missing" }
  | { status: "error" };

async function loadDetailState(customerId: string): Promise<DetailState> {
  const user = await getSessionUser();
  if (!user) redirect("/login");
  if (!can(user, Permission.CUSTOMER_READ)) {
    return { status: "error" };
  }

  try {
    const detail = await getCustomerAdminDetail(prisma, customerId);
    return { status: "ready", detail };
  } catch (error) {
    if (error instanceof Error && error.message === "NOT_FOUND") {
      return { status: "missing" };
    }
    logger.error(
      { err: error, customerId },
      "customer admin detail page failed",
    );
    return { status: "error" };
  }
}

export default async function AdminClientDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const initialState = await loadDetailState(id);
  return (
    <main>
      <CustomerDetailAdmin customerId={id} initialState={initialState} />
    </main>
  );
}
