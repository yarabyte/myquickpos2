import Image from "next/image";
import { fr } from "@/i18n/fr";
import { cn } from "@/lib/utils";

type BrandMarkProps = {
  name: string;
  logoUrl: string | null;
  size?: "sm" | "md" | "lg";
  className?: string;
};

const SIZE = {
  sm: { box: "size-11", px: 44, text: "text-base" },
  md: { box: "size-14", px: 56, text: "text-lg" },
  lg: { box: "size-20", px: 80, text: "text-2xl" },
} as const;

export function BrandMark({
  name,
  logoUrl,
  size = "sm",
  className,
}: BrandMarkProps) {
  const spec = size === "lg" ? SIZE.lg : size === "md" ? SIZE.md : SIZE.sm;
  if (logoUrl) {
    return (
      <Image
        src={logoUrl}
        alt={fr.home.logoAlt.replace("{name}", name)}
        width={spec.px}
        height={spec.px}
        className={cn(spec.box, "rounded-2xl object-contain", className)}
        priority={size !== "sm"}
      />
    );
  }
  return (
    <span
      className={cn(
        "bg-accent text-accent-foreground flex items-center justify-center rounded-2xl font-semibold shadow-sm",
        spec.box,
        spec.text,
        className,
      )}
      aria-hidden
    >
      {name.slice(0, 1).toUpperCase()}
    </span>
  );
}
