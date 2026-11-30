import { beforeEach, describe, expect, it, vi } from "vitest";

import { getInstallSnapshot, listenForInstallPrompt, promptInstall, resetInstallPromptForTests, subscribeInstall } from "@/lib/pwa/installPrompt";

/** The event Chromium fires when the site can be installed, as far as the page sees it. */
function promptEvent(outcome: "accepted" | "dismissed") {
  const event = new Event("beforeinstallprompt", { cancelable: true }) as Event & {
    prompt: () => Promise<void>;
    userChoice: Promise<{ outcome: string; platform: string }>;
  };
  event.prompt = vi.fn(async () => {});
  event.userChoice = Promise.resolve({ outcome, platform: "web" });
  return event;
}

describe("the install prompt store", () => {
  let win: EventTarget;

  beforeEach(() => {
    resetInstallPromptForTests();
    win = new EventTarget();
    listenForInstallPrompt(win);
  });

  it("holds nothing until the browser offers an install", () => {
    expect(getInstallSnapshot()).toEqual({ canPrompt: false, justInstalled: false });
  });

  it("holds the browser's prompt without cancelling the browser's own install offer", () => {
    const e = promptEvent("accepted");
    win.dispatchEvent(e);
    expect(getInstallSnapshot().canPrompt).toBe(true);
    expect(e.defaultPrevented).toBe(false);
  });

  it("opens the browser's own prompt once, and reports the person's answer", async () => {
    const e = promptEvent("accepted");
    win.dispatchEvent(e);
    await expect(promptInstall()).resolves.toBe("accepted");
    expect(e.prompt).toHaveBeenCalledTimes(1);
    // A prompt can be used once: the button goes until the browser offers another.
    expect(getInstallSnapshot().canPrompt).toBe(false);
    await expect(promptInstall()).resolves.toBe("unavailable");
  });

  it("reports a dismissal, and the browser may offer again on a later page", async () => {
    win.dispatchEvent(promptEvent("dismissed"));
    await expect(promptInstall()).resolves.toBe("dismissed");
    win.dispatchEvent(promptEvent("accepted"));
    expect(getInstallSnapshot().canPrompt).toBe(true);
  });

  it("marks the site installed when the browser says so, from its own menu too", () => {
    win.dispatchEvent(promptEvent("accepted"));
    win.dispatchEvent(new Event("appinstalled"));
    expect(getInstallSnapshot()).toEqual({ canPrompt: false, justInstalled: true });
  });

  it("tells subscribers when anything changes", () => {
    const seen: boolean[] = [];
    const stop = subscribeInstall(() => seen.push(getInstallSnapshot().canPrompt));
    win.dispatchEvent(promptEvent("accepted"));
    stop();
    win.dispatchEvent(new Event("appinstalled"));
    expect(seen).toEqual([true]);
  });

  it("listens once, however many times it's started", () => {
    listenForInstallPrompt(win);
    const seen: number[] = [];
    const stop = subscribeInstall(() => seen.push(1));
    win.dispatchEvent(promptEvent("accepted"));
    stop();
    expect(seen).toEqual([1]);
  });

  it("keeps the snapshot the same object between changes, as useSyncExternalStore needs", () => {
    expect(getInstallSnapshot()).toBe(getInstallSnapshot());
  });
});
