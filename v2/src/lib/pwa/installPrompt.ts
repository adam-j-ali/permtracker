/**
 * The browser's install prompt, held from the moment it's offered.
 *
 * Chromium fires `beforeinstallprompt` once per page load, as soon as the site meets its install criteria, which can
 * be before React has hydrated, and the site moves between pages without loading again. So the listener starts in
 * src/instrumentation-client.ts, before the app runs, and keeps the event here for whichever page asks for it
 * later (the "PERM Tracker app" page, Settings). React reads it through `useSyncExternalStore`
 * (src/components/pwa/InstallPrompt.tsx).
 *
 * The event's default is left alone: holding it doesn't take away the browser's own install offer, so nothing
 * changes for a visitor who never opens those pages. `prompt()` works on the held event either way; it needs the
 * click that calls it, and works once.
 */

interface BeforeInstallPromptEvent extends Event {
  prompt(): Promise<void>;
  readonly userChoice: Promise<{ outcome: "accepted" | "dismissed"; platform: string }>;
}

export interface InstallSnapshot {
  /** The browser has offered its install prompt, and it hasn't been used. */
  canPrompt: boolean;
  /** The browser reported an install in this page, from our button or its own menu. */
  justInstalled: boolean;
}

export type PromptOutcome = "accepted" | "dismissed" | "unavailable";

const NONE: InstallSnapshot = { canPrompt: false, justInstalled: false };

let held: BeforeInstallPromptEvent | null = null;
let snapshot: InstallSnapshot = NONE;
const listeners = new Set<() => void>();
const started = new WeakSet<EventTarget>();
/** Called when the browser reports an install (the analytics count, set by the caller that starts the listener). */
let onInstalled: (() => void) | null = null;

function set(next: InstallSnapshot): void {
  if (next.canPrompt === snapshot.canPrompt && next.justInstalled === snapshot.justInstalled) return;
  snapshot = next;
  for (const l of listeners) l();
}

/** Start listening on the page's window. Safe to call more than once. */
export function listenForInstallPrompt(win: EventTarget, installed?: () => void): void {
  if (installed) onInstalled = installed;
  if (started.has(win)) return;
  started.add(win);
  win.addEventListener("beforeinstallprompt", (event) => {
    held = event as BeforeInstallPromptEvent;
    set({ canPrompt: true, justInstalled: false });
  });
  win.addEventListener("appinstalled", () => {
    held = null;
    set({ canPrompt: false, justInstalled: true });
    onInstalled?.();
  });
}

export function subscribeInstall(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function getInstallSnapshot(): InstallSnapshot {
  return snapshot;
}

/** The server never holds a prompt. */
export function getServerInstallSnapshot(): InstallSnapshot {
  return NONE;
}

/** Open the browser's own install prompt. Call it from a click. */
export async function promptInstall(): Promise<PromptOutcome> {
  const event = held;
  if (!event) return "unavailable";
  // A prompt works once: whatever the answer, the button goes until the browser offers it again.
  held = null;
  set({ ...snapshot, canPrompt: false });
  try {
    await event.prompt();
    const choice = await event.userChoice;
    return choice.outcome;
  } catch {
    return "unavailable";
  }
}

/** Tests only: forget the held prompt and every listener. */
export function resetInstallPromptForTests(): void {
  held = null;
  snapshot = NONE;
  listeners.clear();
  onInstalled = null;
}
