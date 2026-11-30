import { describe, expect, it } from "vitest";

import { installView, isRunningInstalled, type DeviceFacts } from "@/lib/pwa/installGuide";

/** Real user-agent strings, one per browser the page has to answer. */
const UA = {
  iphoneSafari:
    "Mozilla/5.0 (iPhone; CPU iPhone OS 18_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Mobile/15E148 Safari/604.1",
  iphoneChrome:
    "Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/138.0.7204.156 Mobile/15E148 Safari/604.1",
  iphoneEdge:
    "Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 EdgiOS/138.0.3351.83 Mobile/15E148 Safari/605.1.15",
  iphoneFirefox:
    "Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) FxiOS/141.0 Mobile/15E148 Safari/605.1.15",
  iphoneFacebook:
    "Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 [FBAN/FBIOS;FBAV/520.0.0.38.101;FBBV/123;FBDV/iPhone15,2;FBMD/iPhone;FBSN/iOS;FBSV/18.5;FBSS/3;FBID/phone;FBLC/en_US;FBOP/5]",
  // An iPad asks for the desktop site by default and says it's a Mac.
  ipad: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Safari/605.1.15",
  macSafari:
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Safari/605.1.15",
  macChrome:
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/138.0.0.0 Safari/537.36",
  windowsEdge:
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/138.0.0.0 Safari/537.36 Edg/138.0.0.0",
  windowsFirefox: "Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:141.0) Gecko/20100101 Firefox/141.0",
  androidChrome:
    "Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/138.0.0.0 Mobile Safari/537.36",
  androidSamsung:
    "Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/28.0 Chrome/130.0.0.0 Mobile Safari/537.36",
  androidFirefox: "Mozilla/5.0 (Android 14; Mobile; rv:141.0) Gecko/141.0 Firefox/141.0",
  // A link opened inside an app (Facebook here) on Android: a web view, which can't add to the home screen.
  androidWebView:
    "Mozilla/5.0 (Linux; Android 14; Pixel 8 Build/AP2A; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/138.0.0.0 Mobile Safari/537.36 [FB_IAB/FB4A;FBAV/520.0.0.38.101;]",
};

function facts(userAgent: string, extra: Partial<DeviceFacts> = {}): DeviceFacts {
  return { userAgent, platform: "", maxTouchPoints: 0, standalone: false, canPrompt: false, justInstalled: false, ...extra };
}

describe("installView: what the page offers this browser", () => {
  it("offers the button when the browser has handed over its install prompt", () => {
    expect(installView(facts(UA.androidChrome, { canPrompt: true }))).toEqual({ kind: "button", device: "android" });
    expect(installView(facts(UA.windowsEdge, { canPrompt: true }))).toEqual({ kind: "button", device: "computer" });
    expect(installView(facts(UA.macChrome, { canPrompt: true }))).toEqual({ kind: "button", device: "computer" });
  });

  it("says it's installed when the page runs from the home screen, prompt or not", () => {
    expect(installView(facts(UA.iphoneSafari, { standalone: true }))).toEqual({ kind: "installed", just: false });
    expect(installView(facts(UA.androidChrome, { standalone: true, canPrompt: true }))).toEqual({ kind: "installed", just: false });
  });

  it("says it's just been added once the browser reports the install", () => {
    expect(installView(facts(UA.androidChrome, { justInstalled: true }))).toEqual({ kind: "installed", just: true });
  });

  it("shows an iPhone the steps for its own browser", () => {
    expect(installView(facts(UA.iphoneSafari))).toEqual({ kind: "steps", guide: "iphone-safari" });
    expect(installView(facts(UA.iphoneChrome))).toEqual({ kind: "steps", guide: "iphone-chrome" });
    expect(installView(facts(UA.iphoneEdge))).toEqual({ kind: "steps", guide: "iphone-other" });
    expect(installView(facts(UA.iphoneFirefox))).toEqual({ kind: "steps", guide: "iphone-other" });
  });

  it("knows an iPad that reports itself as a Mac by its touch screen", () => {
    expect(installView(facts(UA.ipad, { platform: "MacIntel", maxTouchPoints: 5 }))).toEqual({ kind: "steps", guide: "iphone-safari" });
    expect(installView(facts(UA.macSafari, { platform: "MacIntel", maxTouchPoints: 0 }))).toEqual({ kind: "steps", guide: "computer-safari" });
  });

  it("tells a page opened inside another app to open it in the browser first", () => {
    expect(installView(facts(UA.iphoneFacebook))).toEqual({ kind: "in-app", device: "iphone" });
    expect(installView(facts(UA.androidWebView))).toEqual({ kind: "in-app", device: "android" });
  });

  it("shows Android browsers without a prompt the menu's steps", () => {
    expect(installView(facts(UA.androidChrome))).toEqual({ kind: "steps", guide: "android" });
    expect(installView(facts(UA.androidSamsung))).toEqual({ kind: "steps", guide: "android" });
    expect(installView(facts(UA.androidFirefox))).toEqual({ kind: "steps", guide: "android" });
  });

  it("shows Chrome and Edge on a computer the address bar's steps until the prompt arrives", () => {
    expect(installView(facts(UA.macChrome))).toEqual({ kind: "steps", guide: "computer-chromium" });
    expect(installView(facts(UA.windowsEdge))).toEqual({ kind: "steps", guide: "computer-chromium" });
  });

  it("says plainly that Firefox on a computer can't add a site", () => {
    expect(installView(facts(UA.windowsFirefox))).toEqual({ kind: "no-install" });
  });
});

describe("isRunningInstalled: the page is open from the home screen or as an app", () => {
  const media = (match: string | null) => (query: string) => ({ matches: match !== null && query === `(display-mode: ${match})` });

  it("reads the display mode the manifest asks for, and the modes a browser may open it in", () => {
    expect(isRunningInstalled({ matchMedia: media("standalone"), navigator: {} })).toBe(true);
    expect(isRunningInstalled({ matchMedia: media("window-controls-overlay"), navigator: {} })).toBe(true);
    expect(isRunningInstalled({ matchMedia: media("minimal-ui"), navigator: {} })).toBe(true);
    expect(isRunningInstalled({ matchMedia: media("browser"), navigator: {} })).toBe(false);
  });

  it("reads iOS's own flag for a page opened from the home screen", () => {
    expect(isRunningInstalled({ matchMedia: media(null), navigator: { standalone: true } })).toBe(true);
    expect(isRunningInstalled({ matchMedia: media(null), navigator: { standalone: false } })).toBe(false);
  });

  it("answers false where the browser can't say", () => {
    expect(isRunningInstalled({ navigator: {} })).toBe(false);
    // A stand-in matchMedia that hands back nothing (an old web view, a test's mock) is "not installed", not a crash.
    expect(isRunningInstalled({ matchMedia: () => undefined, navigator: {} })).toBe(false);
  });
});
