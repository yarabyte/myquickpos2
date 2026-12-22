"use client";

import {
  CupSoda,
  LayoutGrid,
  UtensilsCrossed,
  Wine,
  type LucideIcon,
} from "lucide-react";
import { categoryTone, type CategoryTone } from "@/lib/salle-category-style";
import { cn } from "@/lib/utils";

const ICONS: Record<CategoryTone, LucideIcon> = {
  buffet: UtensilsCrossed,
  drink: CupSoda,
  bar: Wine,
  food: UtensilsCrossed,
  other: LayoutGrid,
};

export function CategoryMark({
  name,
  className,
}: {
  name: string;
  className?: string;
}) {
  const Icon = name.trim() === "" ? LayoutGrid : ICONS[categoryTone(name)];
  return <Icon className={cn("size-4 shrink-0", className)} aria-hidden />;
}
