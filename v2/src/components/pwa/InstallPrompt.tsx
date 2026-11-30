"use client";

/**
 * `useInstallPrompt`: what this browser can do to put PERM Tracker on its home screen, for the "PERM Tracker app"
 * page and Settings.
 *
 * The browser's prompt is held from before hydration (src/lib/pwa/installPrompt.ts, started in
 * src/instrumentation-client.ts), so a page reached by a link still has it. The device is read after mounting:
 * the server can't know it, so `view` is null on the server and on the first render, and the callers render the
 * steps for every device until then.
 */

import { useCallback, useEffect, useState, useSyncExternalStore } from "react";

import { installView, readDeviceFacts, type InstallView } from "@/lib/pwa/installGuide";
import {
  getInstallSnapshot,
  getServerInstallSnapshot,
  promptInstall as openPrompt,
  subscribeInstall,
  type PromptOutcome,
} from "@/lib/pwa/installPrompt";
import { analytics } from "@/lib/analytics";

export interface InstallPromptState {
  /** What to offer this browser; null until the page has read the device. */
  view: InstallView | null;
  /** Open the browser's own install prompt (only when `view.kind` is "button"). */
  promptInstall: () => Promise<PromptOutcome>;
}

export function useInstallPrompt(where: "page" | "settings"): InstallPromptState {
  const snapshot = useSyncExternalStore(subscribeInstall, getInstallSnapshot, getServerInstallSnapshot);
  const [view, setView] = useState<InstallView | null>(null);

  useEffect(() => {
    setView(installView(readDeviceFacts(snapshot)));
  }, [snapshot]);

  const promptInstall = useCallback(async () => {
    const outcome = await openPrompt();
    analytics.capture("app_install_prompt", { outcome, where });
    return outcome;
  }, [where]);

  return { view, promptInstall };
}
