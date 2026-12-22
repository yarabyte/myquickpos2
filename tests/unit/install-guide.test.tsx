/** @vitest-environment happy-dom */
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { InstallGuide } from "@/components/app/install-guide";
import { fr } from "@/i18n/fr";
import {
  ensureInstallPromptCapture,
  getDeferredInstallPrompt,
  promptInstall,
  resetInstallPromptForTests,
} from "@/lib/pwa-install";

function stubMatchMedia(standalone: boolean) {
  Object.defineProperty(window, "matchMedia", {
    configurable: true,
    writable: true,
    value: (query: string) => ({
      matches: standalone && query.includes("standalone"),
      media: query,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
      addListener: () => undefined,
      removeListener: () => undefined,
      dispatchEvent: () => false,
      onchange: null,
    }),
  });
}

function stubUserAgent(userAgent: string) {
  Object.defineProperty(navigator, "userAgent", {
    configurable: true,
    get: () => userAgent,
  });
}

describe("InstallGuide", () => {
  beforeEach(() => {
    resetInstallPromptForTests();
    stubMatchMedia(false);
    stubUserAgent(
      "Mozilla/5.0 (Linux; Android 13; Tab 60) Chrome/120.0.0.0 Safari/537.36",
    );
  });

  afterEach(() => {
    resetInstallPromptForTests();
  });

  it("indique le menu Chrome sur une tablette Android tant que le bouton n’est pas prêt", async () => {
    render(<InstallGuide pathLabel={fr.login.title} />);

    expect(
      await screen.findByText(
        fr.offline.installTitle.replace("{path}", fr.login.title),
      ),
    ).toBeVisible();
    expect(screen.getByText(fr.offline.installHintAndroidMenu)).toBeVisible();
    expect(
      screen.queryByRole("button", { name: fr.offline.installCta }),
    ).toBeNull();
  });

  it("affiche Installer quand Chrome autorise l’installation", async () => {
    const user = userEvent.setup();
    const prompt = vi.fn().mockResolvedValue(undefined);
    render(<InstallGuide pathLabel={fr.login.title} />);
    await screen.findByText(fr.offline.installHintAndroidMenu);

    const event = new Event("beforeinstallprompt", { cancelable: true });
    Object.assign(event, {
      prompt,
      userChoice: Promise.resolve({ outcome: "accepted" as const }),
    });
    window.dispatchEvent(event);

    const button = await screen.findByRole("button", {
      name: fr.offline.installCta,
    });
    await user.click(button);
    expect(prompt).toHaveBeenCalledTimes(1);
  });

  it("disparaît une fois l’application déjà ouverte en mode installé", async () => {
    stubMatchMedia(true);
    const { container } = render(<InstallGuide pathLabel={fr.login.title} />);
    await waitFor(() => {
      expect(container).toBeEmptyDOMElement();
    });
  });
});

describe("capture du prompt d’installation", () => {
  beforeEach(() => {
    resetInstallPromptForTests();
  });

  afterEach(() => {
    resetInstallPromptForTests();
  });

  it("garde le prompt même s’il arrive avant l’écran d’installation", async () => {
    ensureInstallPromptCapture();
    const event = new Event("beforeinstallprompt", { cancelable: true });
    Object.assign(event, {
      prompt: vi.fn().mockResolvedValue(undefined),
      userChoice: Promise.resolve({ outcome: "dismissed" as const }),
    });
    window.dispatchEvent(event);

    expect(getDeferredInstallPrompt()).not.toBeNull();
    await expect(promptInstall()).resolves.toBe("dismissed");
    expect(getDeferredInstallPrompt()).toBeNull();
  });
});
