import { redirect } from "next/navigation";
import { prisma } from "@/lib/db";
import { getSessionUser } from "@/lib/session";

export default async function HomePage() {
  try {
    const settings = await prisma.settings.findUnique({
      where: { id: "default" },
    });
    if (!settings?.installCompletedAt) {
      redirect("/setup");
    }
  } catch {
    redirect("/setup");
  }

  const user = await getSessionUser();
  if (!user) {
    redirect("/login");
  }

  if (user.role === "CASHIER") redirect("/caisse");
  if (user.role === "WAITER") redirect("/salle");
  redirect("/admin");
}
