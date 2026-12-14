import { readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  APP_PATH_PREFIXES,
  MASKED_TAB_TITLE,
  MASKED_TITLE_ATTRIBUTE,
  PRIVACY_MASK_BOOT,
  PRIVACY_MASK_CLASS,
  PRIVACY_MASK_STORAGE_KEY,
  isPrivacyMaskOn,
  isPrivacyMaskShortcut,
  liftPrivacyMaskFromPage,
  readCachedPrivacyMask,
  setPrivacyMask,
  subscribePrivacyMask,
  watchPrivateTitles,
  watchTabTitle,
} from "../privacyMask";

/** MutationObserver callbacks run as microtasks: let them. */
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

const key = (over: Partial<KeyboardEvent> = {}) =>
  ({ altKey: true, shiftKey: true, ctrlKey: false, metaKey: false, code: "KeyP", key: "P", repeat: false, ...over }) as KeyboardEvent;

beforeEach(() => {
  setPrivacyMask(false);
  window.localStorage.clear();
  document.body.innerHTML = "";
});

afterEach(() => {
  // Spies first: a test that blocks storage must not leave it blocked for the cleanup or the next test (a shuffled
  // order ran the blocked-storage test before the switch's, Dec 13 2026, seeds 3 and 8).
  vi.restoreAllMocks();
  setPrivacyMask(false);
  window.localStorage.clear();
  document.body.innerHTML = "";
});

describe("the shortcut", () => {
  it("is Alt+Shift+P, by the physical key, whatever character Option makes on a Mac", () => {
    expect(isPrivacyMaskShortcut(key())).toBe(true);
    expect(isPrivacyMaskShortcut(key({ key: "∏" }))).toBe(true);
    expect(isPrivacyMaskShortcut(key({ code: "", key: "p" }))).toBe(true);
  });

  it("is nothing else: another key, a missing modifier, an extra one, or a key held down", () => {
    expect(isPrivacyMaskShortcut(key({ code: "KeyK", key: "K" }))).toBe(false);
    expect(isPrivacyMaskShortcut(key({ shiftKey: false }))).toBe(false);
    expect(isPrivacyMaskShortcut(key({ altKey: false }))).toBe(false);
    expect(isPrivacyMaskShortcut(key({ ctrlKey: true }))).toBe(false);
    // Cmd+Shift+P is Firefox's private window, and Cmd+K the app's search: neither is the mask.
    expect(isPrivacyMaskShortcut(key({ metaKey: true }))).toBe(false);
    expect(isPrivacyMaskShortcut(key({ repeat: true }))).toBe(false);
  });
});

describe("the switch", () => {
  it("puts the class on <html>, keeps this browser's copy, and tells each reader once per change", () => {
    // Arrange
    const heard = vi.fn();
    const stop = subscribePrivacyMask(heard);

    // Act
    setPrivacyMask(true);
    setPrivacyMask(true);

    // Assert
    expect(document.documentElement.classList.contains(PRIVACY_MASK_CLASS)).toBe(true);
    expect(isPrivacyMaskOn()).toBe(true);
    expect(window.localStorage.getItem(PRIVACY_MASK_STORAGE_KEY)).toBe("1");
    expect(readCachedPrivacyMask()).toBe(true);
    expect(heard).toHaveBeenCalledTimes(1);

    setPrivacyMask(false);
    expect(document.documentElement.classList.contains(PRIVACY_MASK_CLASS)).toBe(false);
    expect(readCachedPrivacyMask()).toBe(false);
    expect(heard).toHaveBeenCalledTimes(2);
    stop();
  });

  it("leaving the app takes the mask off the page but keeps the saved switch for the way back", () => {
    setPrivacyMask(true);
    liftPrivacyMaskFromPage();
    expect(document.documentElement.classList.contains(PRIVACY_MASK_CLASS)).toBe(false);
    expect(isPrivacyMaskOn()).toBe(false);
    expect(readCachedPrivacyMask()).toBe(true);
  });

  it("reads off when the browser blocks storage", () => {
    const blocked = vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    try {
      expect(readCachedPrivacyMask()).toBe(false);
    } finally {
      blocked.mockRestore();
    }
  });
});

describe("the boot script", () => {
  /** Runs the inline script against a page at `path` whose storage holds `stored`. */
  function boot(path: string, stored: string | null): boolean {
    const classes = new Set<string>();
    const fakeDocument = { documentElement: { classList: { add: (c: string) => classes.add(c) } } };
    const fakeStorage = { getItem: (k: string) => (k === PRIVACY_MASK_STORAGE_KEY ? stored : null) };
    new Function("location", "localStorage", "document", PRIVACY_MASK_BOOT)({ pathname: path }, fakeStorage, fakeDocument);
    return classes.has(PRIVACY_MASK_CLASS);
  }

  it("masks a signed-in page this browser last masked, before it paints", () => {
    expect(boot("/cases", "1")).toBe(true);
    expect(boot("/cases/abc123/edit", "1")).toBe(true);
    expect(boot("/dashboard", "1")).toBe(true);
  });

  it("leaves a public page, and a page this browser didn't mask, as they are", () => {
    expect(boot("/", "1")).toBe(false);
    expect(boot("/perm-case-status", "1")).toBe(false);
    expect(boot("/cases-of-note", "1")).toBe(false);
    expect(boot("/cases", "0")).toBe(false);
    expect(boot("/cases", null)).toBe(false);
  });

  it("knows every page of the signed-in app", () => {
    const appDir = join(process.cwd(), "src/app/(authenticated)");
    const folders = readdirSync(appDir)
      .filter((name) => statSync(join(appDir, name)).isDirectory())
      // Shared parts and tests, not pages.
      .filter((name) => name !== "components" && name !== "__tests__");
    expect([...APP_PATH_PREFIXES].sort()).toEqual(folders.sort());
  });
});

describe("what CSS can't blur", () => {
  it("moves the tooltip off every hidden detail, later ones too, and puts each back after", async () => {
    // Arrange
    document.body.innerHTML = `
      <p data-private title="Acme Corp">Acme Corp</p>
      <div data-private><a title="IOE0000000012" href="#">IOE0000000012</a></div>
      <iframe data-private title="passport.pdf"></iframe>
      <button title="Add to favorites">Star</button>`;

    // Act
    const undo = watchPrivateTitles(document.body);
    const later = document.createElement("span");
    later.setAttribute("data-private", "");
    later.setAttribute("title", "Maria Gonzalez");
    document.body.append(later);
    await settle();

    // Assert: no hidden detail keeps a tooltip; a frame keeps its name, a plain control its tooltip.
    expect(document.querySelectorAll("[data-private][title]:not(iframe), [data-private] [title]")).toHaveLength(0);
    expect(later.getAttribute(MASKED_TITLE_ATTRIBUTE)).toBe("Maria Gonzalez");
    expect(document.querySelector("iframe")!.getAttribute("title")).toBe("passport.pdf");
    expect(document.querySelector("button")!.getAttribute("title")).toBe("Add to favorites");

    undo();
    expect(document.querySelector("p")!.getAttribute("title")).toBe("Acme Corp");
    expect(document.querySelector("a")!.getAttribute("title")).toBe("IOE0000000012");
    expect(later.getAttribute("title")).toBe("Maria Gonzalez");
    expect(document.querySelectorAll(`[${MASKED_TITLE_ATTRIBUTE}]`)).toHaveLength(0);
  });

  it("holds the tab's title plain through page changes, then gives back the newest page's", async () => {
    // Arrange
    document.title = "Case details | PERM Tracker";

    // Act
    const undo = watchTabTitle(document);
    expect(document.title).toBe(MASKED_TAB_TITLE);
    document.title = "Calendar | PERM Tracker";
    await settle();

    // Assert
    expect(document.title).toBe(MASKED_TAB_TITLE);
    undo();
    expect(document.title).toBe("Calendar | PERM Tracker");
  });
});
