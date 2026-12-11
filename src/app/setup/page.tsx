import { redirect } from "next/navigation";
import { isSetupRequired } from "@/app/actions/setup";
import { SetupWizard } from "@/components/app/setup-wizard";
import { fr } from "@/i18n/fr";

export default async function SetupPage() {
  if (!(await isSetupRequired())) {
    redirect("/login");
  }

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-lg flex-col justify-center gap-6 p-6">
      <div className="space-y-2">
        <h1 className="text-3xl font-semibold tracking-tight">
          {fr.setup.title}
        </h1>
        <p className="text-muted-foreground text-sm">{fr.setup.subtitle}</p>
      </div>
      <SetupWizard />
    </main>
  );
}
