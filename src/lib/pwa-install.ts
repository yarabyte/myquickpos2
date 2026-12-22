export type InstallPlatform = "ios" | "android" | "other";

export type BeforeInstallPromptEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
};

let deferredPrompt: BeforeInstallPromptEvent | null = null;
let captureStarted = false;
const promptListeners = new Set<() => void>();

function notifyPromptListeners(): void {
  for (const listener of promptListeners) {
    listener();
  }
}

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

export function getDeferredInstallPrompt(): BeforeInstallPromptEvent | null {
  return deferredPrompt;
}

export function subscribeInstallPrompt(listener: () => void): () => void {
  promptListeners.add(listener);
  return () => {
    promptListeners.delete(listener);
  };
}

/** Listen as soon as the client bundle runs, before the install banner mounts. */
export function ensureInstallPromptCapture(): void {
  if (captureStarted || typeof window === "undefined") return;
  captureStarted = true;

  window.addEventListener("beforeinstallprompt", (event) => {
    event.preventDefault();
    deferredPrompt = event as BeforeInstallPromptEvent;
    notifyPromptListeners();
  });
  window.addEventListener("appinstalled", () => {
    deferredPrompt = null;
    notifyPromptListeners();
  });
}

export async function promptInstall(): Promise<
  "accepted" | "dismissed" | "unavailable"
> {
  const promptEvent = deferredPrompt;
  if (!promptEvent) return "unavailable";
  deferredPrompt = null;
  notifyPromptListeners();
  await promptEvent.prompt();
  const choice = await promptEvent.userChoice;
  return choice.outcome;
}

/** Test helper: drop the captured prompt and listeners. */
export function resetInstallPromptForTests(): void {
  deferredPrompt = null;
  captureStarted = false;
  promptListeners.clear();
}
