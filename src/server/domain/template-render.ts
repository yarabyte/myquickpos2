/** Escape user-controlled values before interpolating into WhatsApp templates. */
export function escapeTemplateValue(value: string): string {
  return value
    .replace(/\\/g, "\\\\")
    .replace(/\{\{/g, "{ {")
    .replace(/\}\}/g, "} }")
    .replace(/[\r\n\t]+/g, " ")
    .trim();
}

export function renderTemplate(
  template: string,
  variables: Record<string, string>,
): string {
  return template.replace(
    /\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g,
    (_match, key: string) => {
      if (!Object.hasOwn(variables, key)) {
        return "";
      }
      const raw = variables[key as keyof typeof variables];
      if (raw === undefined) {
        return "";
      }
      return escapeTemplateValue(raw);
    },
  );
}
