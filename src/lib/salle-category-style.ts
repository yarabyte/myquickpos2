export type CategoryTone = "buffet" | "drink" | "bar" | "food" | "other";

function fold(name: string): string {
  return name.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
}

function tokens(name: string): string[] {
  return fold(name)
    .split(/[^a-z0-9]+/)
    .filter((part) => part.length > 0);
}

function hasAny(name: string, words: readonly string[]): boolean {
  const parts = tokens(name);
  const folded = fold(name);
  return words.some((word) =>
    word.length <= 3 ? parts.includes(word) : folded.includes(word),
  );
}

/** Visual family for a catalog category. Names come from the restaurant catalog. */
export function categoryTone(name: string): CategoryTone {
  if (hasAny(name, ["buffet"])) return "buffet";
  if (hasAny(name, ["bar", "alcool", "vin", "whisky", "cocktail"]))
    return "bar";
  if (hasAny(name, ["boisson", "soft", "jus", "eau", "drink"])) return "drink";
  if (hasAny(name, ["plat", "dessert", "entree", "menu"])) return "food";
  return "other";
}

const CATEGORY_TONE_CLASS: Record<
  CategoryTone,
  { chip: string; tile: string; mark: string }
> = {
  buffet: {
    chip: "border-accent/50 bg-accent/15 text-foreground",
    tile: "border-t-accent bg-accent/5",
    mark: "text-foreground",
  },
  drink: {
    chip: "border-info/40 bg-info/10 text-foreground",
    tile: "border-t-info bg-info/5",
    mark: "text-foreground",
  },
  bar: {
    chip: "border-primary/40 bg-primary/10 text-foreground",
    tile: "border-t-primary bg-primary/5",
    mark: "text-foreground",
  },
  food: {
    chip: "border-success/40 bg-success/10 text-foreground",
    tile: "border-t-success bg-success/5",
    mark: "text-foreground",
  },
  other: {
    chip: "border-border bg-muted text-muted-foreground",
    tile: "border-t-border bg-card",
    mark: "text-muted-foreground",
  },
};

export function categoryToneClass(tone: CategoryTone): {
  chip: string;
  tile: string;
  mark: string;
} {
  switch (tone) {
    case "buffet":
      return CATEGORY_TONE_CLASS.buffet;
    case "drink":
      return CATEGORY_TONE_CLASS.drink;
    case "bar":
      return CATEGORY_TONE_CLASS.bar;
    case "food":
      return CATEGORY_TONE_CLASS.food;
    case "other":
      return CATEGORY_TONE_CLASS.other;
  }
}
