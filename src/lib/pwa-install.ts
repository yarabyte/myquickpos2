export type InstallPlatform = "ios" | "android" | "other";

export function isStandaloneDisplay(input: {
  matchMediaStandalone: boolean;
  navigatorStandalone: boolean;
}): boolean {
  return input.matchMediaStandalone || input.navigatorStandalone;
}

export function detectInstallPlatform(userAgent: string): InstallPlatform {
  const ua = userAgent.toLowerCase();
  if (/iphone|ipad|ipod/.test(ua)) return "ios";
  if (ua.includes("android")) return "android";
  return "other";
}
