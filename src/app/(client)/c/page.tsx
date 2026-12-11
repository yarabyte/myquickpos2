import { ClientSpace } from "@/components/app/client-space";

type PageProps = {
  searchParams: Promise<{ p?: string }>;
};

export default async function ClientHomePage({ searchParams }: PageProps) {
  const params = await searchParams;
  const initialPhone = typeof params.p === "string" ? params.p : "";
  return <ClientSpace initialPhone={initialPhone} />;
}
