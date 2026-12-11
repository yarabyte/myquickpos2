import { hexToOklch, pickForeground } from "@/server/domain/branding";

export type BrandingColors = {
  primary: string;
  secondary: string;
  accent: string;
};

export function brandingStyleVars(
  colors: BrandingColors,
): Record<string, string> {
  const primaryFg = pickForeground(colors.primary);
  const secondaryFg = pickForeground(colors.secondary);
  const accentFg = pickForeground(colors.accent);

  return {
    "--primary": hexToOklch(colors.primary),
    "--primary-foreground": hexToOklch(primaryFg),
    "--secondary": hexToOklch(colors.secondary),
    "--secondary-foreground": hexToOklch(secondaryFg),
    "--accent": hexToOklch(colors.accent),
    "--accent-foreground": hexToOklch(accentFg),
    "--ring": hexToOklch(colors.primary),
  };
}
