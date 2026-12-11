import { fr } from "@/i18n/fr";

/** Libellé humain pour une action d’audit ; repli sur le code technique. */
export function auditActionLabel(action: string): string {
  const map = fr.audit.actions as Record<string, string>;
  if (map[action]) return map[action];
  const prefix = action.split(".")[0] ?? "";
  const domain = (fr.audit.domains as Record<string, string>)[prefix];
  if (domain) return `${domain} — ${action.slice(prefix.length + 1)}`;
  return action;
}

export function auditDomainKey(action: string): string {
  return action.split(".")[0] ?? "other";
}

export function auditEntityTypeLabel(entityType: string | null): string {
  if (!entityType) return "—";
  const map = fr.audit.entityTypes as Record<string, string>;
  return map[entityType] ?? entityType;
}
