export type AppManifestIcon = {
  src: string;
  sizes: string;
  type: string;
  purpose: string;
};

export type AppManifest = {
  id: string;
  name: string;
  short_name: string;
  description: string;
  start_url: string;
  scope: string;
  display: "standalone";
  orientation: "any" | "portrait";
  background_color: string;
  theme_color: string;
  lang: string;
  icons: AppManifestIcon[];
};

const ICONS: AppManifestIcon[] = [
  {
    src: "/api/icons/192",
    sizes: "192x192",
    type: "image/png",
    purpose: "any",
  },
  {
    src: "/api/icons/512",
    sizes: "512x512",
    type: "image/png",
    purpose: "any",
  },
  {
    src: "/api/icons/512-maskable",
    sizes: "512x512",
    type: "image/png",
    purpose: "maskable",
  },
];

export function buildAppManifest(input: {
  id: string;
  name: string;
  description: string;
  startUrl: string;
  scope: string;
  primary: string;
  secondary: string;
  orientation?: "any" | "portrait";
}): AppManifest {
  const name = input.name.trim() || "Restaurant";
  return {
    id: input.id,
    name,
    short_name: name.slice(0, 12),
    description: input.description,
    start_url: input.startUrl,
    scope: input.scope,
    display: "standalone",
    orientation: input.orientation ?? "any",
    background_color: input.secondary,
    theme_color: input.primary,
    lang: "fr",
    icons: ICONS,
  };
}
