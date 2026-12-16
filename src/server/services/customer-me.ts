import { prisma } from "@/lib/db";
import { getEnv } from "@/lib/env";
import { getSessionUser } from "@/lib/session";
import { signCustomerQr } from "@/server/domain/customer-qr";

export type SignedInCustomer = {
  id: string;
  customerNumber: string | null;
  firstName: string | null;
  lastName: string | null;
  birthDay: number | null;
  birthMonth: number | null;
  loyaltyConsent: boolean;
  marketingConsent: boolean;
  qrToken: string;
};

/** Customer already signed in, or null. Used to paint /c without a second round trip. */
export async function loadSignedInCustomer(): Promise<SignedInCustomer | null> {
  const user = await getSessionUser();
  if (!user || user.role !== "CUSTOMER") {
    return null;
  }
  const customer = await prisma.customer.findFirst({
    where: { userId: user.id, anonymizedAt: null },
    select: {
      id: true,
      customerNumber: true,
      firstName: true,
      lastName: true,
      birthDay: true,
      birthMonth: true,
      loyaltyConsentAt: true,
      marketingConsentAt: true,
    },
  });
  if (!customer) {
    return null;
  }
  return {
    id: customer.id,
    customerNumber: customer.customerNumber,
    firstName: customer.firstName,
    lastName: customer.lastName,
    birthDay: customer.birthDay,
    birthMonth: customer.birthMonth,
    loyaltyConsent: Boolean(customer.loyaltyConsentAt),
    marketingConsent: Boolean(customer.marketingConsentAt),
    qrToken: signCustomerQr(customer.id, getEnv().AUTH_SECRET),
  };
}
