import { isSafeUploadFilename } from "@/server/services/upload-files";

/** Restrict public logo URLs to the local uploads route. */
export function publicLogoUrl(
  logoUrl: string | null | undefined,
): string | null {
  if (!logoUrl?.startsWith("/uploads/")) {
    return null;
  }
  const filename = logoUrl.slice("/uploads/".length);
  return isSafeUploadFilename(filename) ? logoUrl : null;
}
