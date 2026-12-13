export function buildClientManifest(input: {
  name: string;
  primary: string;
  secondary: string;
}): {
  id: string;
  name: string;
  short_name: string;
  description: string;
  start_url: string;
  scope: string;
  display: "standalone";
  orientation: "portrait";
  background_color: string;
  theme_color: string;
  lang: string;
  icons: Array<{
    src: string;
    sizes: string;
    type: string;
    purpose: string;
  }>;
} {
  const name = input.name.trim() || "Restaurant";
  return {
    id: "/c",
    name,
    short_name: name.slice(0, 12),
    description: "Espace client — fidélité, bons et QR code",
    start_url: "/c",
    scope: "/c",
    display: "standalone",
    orientation: "portrait",
    background_color: input.secondary,
    theme_color: input.primary,
    lang: "fr",
    icons: [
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
    ],
  };
}
