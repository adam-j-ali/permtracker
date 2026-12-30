/**
 * What the "PERM Tracker app" page and Settings offer one browser: the browser's own install prompt behind a
 * button, the steps for that browser, a note that it's already installed, or a plain "this browser can't".
 *
 * Pure, so every case is tested (installGuide.test.ts): the page reads the facts from the browser once
 * (`readDeviceFacts`) and hands them here.
 *
 * Who can install, as of Nov 2026:
 * - Chromium browsers (Chrome, Edge, Samsung Internet) fire `beforeinstallprompt` once the site meets their install
 *   criteria and the visitor has used the page a little (web.dev/articles/install-criteria), so the button appears
 *   only after that; until then the steps for the browser's own menu show.
 * - iPhone and iPad have no prompt at all: Safari, and since iOS 16.4 Chrome, Edge and Firefox too, add a site from
 *   the Share menu (MDN, "Making PWAs installable").
 * - Safari on a Mac adds a site to the Dock (File, Add to Dock), Safari 17 and later.
 * - Firefox on a computer doesn't install sites from a manifest; Firefox on Android adds them from its menu.
 * - A page opened inside another app (Facebook, Instagram, an Android web view) can't add anything: it has to be
 *   opened in the browser first.
 */

export type InstallGuide = "iphone-safari" | "iphone-chrome" | "iphone-other" | "android" | "computer-chromium" | "computer-safari";

export type InstallView =
  | { kind: "installed"; just: boolean }
  | { kind: "button"; device: "android" | "computer" }
  | { kind: "steps"; guide: InstallGuide }
  | { kind: "in-app"; device: "iphone" | "android" }
  | { kind: "no-install" };

export interface DeviceFacts {
  userAgent: string;
  /** `navigator.platform`: an iPad asking for the desktop site says "MacIntel". */
  platform: string;
  /** `navigator.maxTouchPoints`: what tells that iPad from a Mac. */
  maxTouchPoints: number;
  /** The page is running from the home screen or as an installed app (`isRunningInstalled`). */
  standalone: boolean;
  /** The browser has handed over its install prompt (`beforeinstallprompt`). */
  canPrompt: boolean;
  /** The browser reported an install in this page (`appinstalled`). */
  justInstalled: boolean;
}

/** In-app browsers: Facebook, Instagram, Messenger, LinkedIn, Snapchat, Line, TikTok, WeChat, Telegram, and Android's web view. */
const IN_APP = /FBAN|FBAV|FB_IAB|Instagram|MessengerForiOS|LinkedInApp|Snapchat|\bLine\/|musical_ly|BytedanceWebview|MicroMessenger|Telegram|; wv\)/;

/** Whether a page is open in another app's own browser, which shares no sign-in with the person's real one. */
export const openedInsideApp = (userAgent: string): boolean => IN_APP.test(userAgent);

export function isIos(f: Pick<DeviceFacts, "userAgent" | "platform" | "maxTouchPoints">): boolean {
  if (/iPhone|iPad|iPod/.test(f.userAgent)) return true;
  // iPadOS asks for the desktop site and reports a Mac; only the touch screen gives it away.
  return f.platform === "MacIntel" && f.maxTouchPoints > 1;
}

export function installView(f: DeviceFacts): InstallView {
  if (f.standalone) return { kind: "installed", just: false };
  if (f.justInstalled) return { kind: "installed", just: true };
  const ua = f.userAgent;
  const android = /Android/.test(ua);
  if (f.canPrompt) return { kind: "button", device: android ? "android" : "computer" };

  if (isIos(f)) {
    if (IN_APP.test(ua)) return { kind: "in-app", device: "iphone" };
    if (/CriOS\//.test(ua)) return { kind: "steps", guide: "iphone-chrome" };
    if (/EdgiOS\/|FxiOS\/|OPiOS\/|OPT\/|DuckDuckGo\/|Brave\//.test(ua)) return { kind: "steps", guide: "iphone-other" };
    return { kind: "steps", guide: "iphone-safari" };
  }

  if (android) {
    if (IN_APP.test(ua)) return { kind: "in-app", device: "android" };
    return { kind: "steps", guide: "android" };
  }

  if (/Firefox\//.test(ua)) return { kind: "no-install" };
  if (/Safari\//.test(ua) && /Version\//.test(ua) && !/Chrome\/|Chromium\/|Edg\//.test(ua)) return { kind: "steps", guide: "computer-safari" };
  return { kind: "steps", guide: "computer-chromium" };
}

/**
 * The display modes an installed copy opens in: the manifest asks for standalone, and a browser may pick another. Never
 * fullscreen: an ordinary browser window reports that on a computer whenever it fills the screen.
 */
const INSTALLED_MODES = ["standalone", "minimal-ui", "window-controls-overlay"] as const;

/** Whether this page is open from the home screen, or as an installed app on a computer. */
export function isRunningInstalled(win: {
  matchMedia?: (query: string) => { matches: boolean } | undefined;
  navigator: { standalone?: boolean };
}): boolean {
  // iOS sets its own flag on a page opened from the home screen.
  if (win.navigator.standalone === true) return true;
  const media = win.matchMedia;
  if (typeof media !== "function") return false;
  // A stand-in matchMedia (an old WebView, a test) can hand back nothing: that's "not installed", never a crash.
  return INSTALLED_MODES.some((mode) => media(`(display-mode: ${mode})`)?.matches === true);
}

/** The facts `installView` needs, read from the browser. */
export function readDeviceFacts(snapshot: { canPrompt: boolean; justInstalled: boolean }): DeviceFacts {
  const nav = navigator as Navigator & { standalone?: boolean };
  return {
    userAgent: nav.userAgent,
    platform: nav.platform || "",
    maxTouchPoints: nav.maxTouchPoints || 0,
    standalone: isRunningInstalled({ matchMedia: typeof window.matchMedia === "function" ? window.matchMedia.bind(window) : undefined, navigator: nav }),
    canPrompt: snapshot.canPrompt,
    justInstalled: snapshot.justInstalled,
  };
}
