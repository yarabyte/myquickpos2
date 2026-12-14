import {
  buildAppManifest,
  type AppManifest,
} from "@/server/domain/app-manifest";

export function buildClientManifest(input: {
  name: string;
  primary: string;
  secondary: string;
}): AppManifest {
  return buildAppManifest({
    id: "/c",
    name: input.name,
    description: "Espace client — fidélité, bons et QR code",
    startUrl: "/c",
    scope: "/c",
    primary: input.primary,
    secondary: input.secondary,
    orientation: "portrait",
  });
}

export function buildStaffManifest(input: {
  name: string;
  primary: string;
  secondary: string;
}): AppManifest {
  return buildAppManifest({
    id: "/",
    name: input.name,
    description: "Gestion de restaurant — caisse, salle, fidélité",
    startUrl: "/login",
    scope: "/",
    primary: input.primary,
    secondary: input.secondary,
  });
}

export function buildSalleManifest(input: {
  name: string;
  primary: string;
  secondary: string;
}): AppManifest {
  return buildAppManifest({
    id: "/salle",
    name: `${input.name.trim() || "Restaurant"} Salle`,
    description: "Tablette salle",
    startUrl: "/salle",
    scope: "/",
    primary: input.primary,
    secondary: input.secondary,
  });
}

export function buildCaisseManifest(input: {
  name: string;
  primary: string;
  secondary: string;
}): AppManifest {
  return buildAppManifest({
    id: "/caisse",
    name: `${input.name.trim() || "Restaurant"} Caisse`,
    description: "Caisse restaurant",
    startUrl: "/caisse",
    scope: "/",
    primary: input.primary,
    secondary: input.secondary,
  });
}
