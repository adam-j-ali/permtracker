import type { InstallGuide } from "@/lib/pwa/installGuide";

/**
 * The words for adding PERM Tracker to a home screen, once: the /app page draws each step, and its panel and
 * Settings say the visitor's own browser's steps in a line (`GUIDES[guide].short`).
 *
 * The browsers' own words, as they print them in Nov 2026: Safari and Chrome on iPhone "Add to Home Screen"
 * (iOS 26 adds "Open as Web App", on by default for a site with a manifest); Chrome on Android "Add to home
 * screen", then "Install"; Chrome and Edge on a computer an install icon at the end of the address bar, then
 * "Install"; Safari on a Mac File, "Add to Dock".
 */

/** Which drawing a step shows (src/components/pwa/StepPicture.tsx). */
export type StepPictureKey =
  | "ios-toolbar"
  | "ios-chrome-bar"
  | "ios-sheet"
  | "ios-add"
  | "android-bar"
  | "android-menu"
  | "android-install"
  | "desktop-bar"
  | "desktop-install"
  | "desktop-window"
  | "mac-file";

export interface InstallStep {
  /** The step, as an instruction. */
  text: string;
  /** One more line, only where a browser differs. */
  note?: string;
  picture: StepPictureKey;
  /** What the drawing shows, for a screen reader. */
  alt: string;
}

export interface GuideWords {
  /** The browser, as the steps' heading names it. */
  browser: string;
  /** The steps in one sentence, for the panel and Settings. */
  short: string;
  steps: InstallStep[];
}

export const GUIDES: Record<InstallGuide, GuideWords> = {
  "iphone-safari": {
    browser: "Safari",
    short: "Tap Share, then Add to Home Screen, then Add.",
    steps: [
      {
        text: "Tap Share.",
        note: "If it isn’t in the bar, tap the three dots first.",
        picture: "ios-toolbar",
        alt: "Safari’s bar at the bottom of an iPhone, with the Share button, a square with an arrow pointing up, marked.",
      },
      {
        text: "Tap Add to Home Screen.",
        note: "Scroll down, or tap More, if it’s not in view.",
        picture: "ios-sheet",
        alt: "The Share menu’s list, with Add to Home Screen marked.",
      },
      {
        text: "Tap Add.",
        note: "Leave Open as Web App on, if you see it.",
        picture: "ios-add",
        alt: "The Add to Home Screen window, showing the PERM Tracker icon and name, with Add marked at the top right.",
      },
    ],
  },
  "iphone-chrome": {
    browser: "Chrome",
    short: "Tap Share in the address bar, then Add to Home Screen, then Add.",
    steps: [
      {
        text: "Tap Share, at the right of the address bar.",
        note: "Then Add to Home Screen and Add, as in Safari.",
        picture: "ios-chrome-bar",
        alt: "Chrome’s address bar at the top of an iPhone, with the Share button at its right end marked.",
      },
    ],
  },
  "iphone-other": {
    browser: "Edge or Firefox",
    short: "Open the browser’s menu, tap Share, then Add to Home Screen.",
    steps: [],
  },
  android: {
    browser: "Chrome, Edge or Samsung Internet",
    short: "Open the browser’s menu, tap Add to home screen, then Install.",
    steps: [
      {
        text: "Tap the menu.",
        note: "Three dots by the address, or three lines at the bottom.",
        picture: "android-bar",
        alt: "A browser’s address bar on an Android phone, with the menu button, three dots, marked.",
      },
      {
        text: "Tap Add to home screen.",
        note: "Some browsers call it Install app.",
        picture: "android-menu",
        alt: "The browser’s menu, with Add to home screen marked.",
      },
      {
        text: "Tap Install.",
        picture: "android-install",
        alt: "The install window, showing the PERM Tracker icon and name, with Install marked.",
      },
    ],
  },
  "computer-chromium": {
    browser: "Chrome or Edge",
    short: "Click the install icon at the right of the address bar, then Install.",
    steps: [
      {
        text: "Click the install icon at the right of the address bar.",
        note: "No icon? Open the browser’s menu and choose Install.",
        picture: "desktop-bar",
        alt: "A browser’s address bar showing permtracker.app, with the install icon at its right end marked.",
      },
      {
        text: "Click Install.",
        picture: "desktop-install",
        alt: "The install window, showing the PERM Tracker icon and name, with Install marked.",
      },
      {
        text: "It opens in its own window.",
        note: "After that, open it from your apps, the Dock or the Start menu.",
        picture: "desktop-window",
        alt: "PERM Tracker in its own window on a computer, with no address bar: the homepage, with the month DOL is deciding and the case lookup.",
      },
    ],
  },
  "computer-safari": {
    browser: "Safari on a Mac",
    short: "Choose File, then Add to Dock.",
    steps: [
      {
        text: "Choose File, then Add to Dock.",
        note: "Then click Add. It needs macOS Sonoma or later.",
        picture: "mac-file",
        alt: "Safari’s File menu on a Mac, with Add to Dock marked.",
      },
    ],
  },
};

/** The page's sections, one per kind of device, and the guides each holds. */
export const DEVICES = [
  { id: "iphone", name: "iPhone or iPad", title: "On an iPhone or iPad", guides: ["iphone-safari", "iphone-chrome"] },
  { id: "android", name: "Android phone", title: "On an Android phone", guides: ["android"] },
  { id: "computer", name: "Computer", title: "On a computer", guides: ["computer-chromium", "computer-safari"] },
] as const satisfies ReadonlyArray<{ id: string; name: string; title: string; guides: readonly InstallGuide[] }>;

export type DeviceId = (typeof DEVICES)[number]["id"];

/** The section a guide sits in, for the panel's "Each step" link. */
export function deviceOf(guide: InstallGuide): DeviceId {
  if (guide.startsWith("iphone")) return "iphone";
  if (guide === "android") return "android";
  return "computer";
}

/** A page opened inside another app, and Firefox on a computer: what to do instead. */
export const IN_APP_WORDS = {
  iphone: "This page is open inside another app, which can’t add it. Open it in Safari first: tap the app’s menu, then Open in browser.",
  android: "This page is open inside another app, which can’t add it. Open it in Chrome first: tap the app’s menu, then Open in browser.",
} as const;

export const NO_INSTALL_WORDS = "Firefox on a computer can’t add sites as apps. Open this page in Chrome, Edge or Safari instead.";
