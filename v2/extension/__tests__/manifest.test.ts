import { readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import { SITES } from "../src/extract";
import { ICONS } from "../src/icons";
import { BUNDLES, EXTENSION_SUMMARY, buildManifest } from "../src/manifest";
import { USCIS_BACKGROUND_READING, USCIS_READING_ENABLED } from "../src/uscis/flags";
import { VISA_STATUS_READING } from "../src/visa/flags";

// Store review weighs every permission, and a broad one is the usual reason
// an extension is held. These hold the manifest to the fewest that work.

const manifest = buildManifest() as {
  permissions: string[];
  host_permissions: string[];
  optional_host_permissions?: string[];
  optional_permissions?: string[];
  content_scripts: { matches: string[] }[];
  description: string;
};

describe("the manifest", () => {
  it("asks for storage, activeTab, scripting, identity and contextMenus, and alarms only with a reading of the person's own account", () => {
    const reading = USCIS_READING_ENABLED || VISA_STATUS_READING ? ["alarms"] : [];
    expect([...manifest.permissions].sort()).toEqual(["activeTab", "contextMenus", "identity", "scripting", "storage", ...reading].sort());
  });

  it("asks for the USCIS account's site only as an optional host, never at install, and only with reading on", () => {
    expect(manifest.host_permissions.join(" ")).not.toContain("uscis.gov");
    expect((manifest.optional_host_permissions ?? []).includes("https://my.uscis.gov/*")).toBe(USCIS_READING_ENABLED);
    expect(manifest.content_scripts.flatMap((c) => c.matches).join(" ")).not.toContain("uscis.gov");
  });

  it("names State's visa status site only as an optional host, and nowhere at all while that reading is off", () => {
    expect((manifest.optional_host_permissions ?? []).includes("https://ceac.state.gov/*")).toBe(VISA_STATUS_READING);
    expect(JSON.stringify({ ...manifest, optional_host_permissions: [] })).not.toContain("state.gov");
    expect(BUNDLES.includes("visa-page")).toBe(VISA_STATUS_READING);
  });

  it("asks for notifications only as an optional permission, and only in a build that reads while the tab is closed", () => {
    // Required, it would show Chrome's "Display notifications" warning and switch the extension off for everyone who has it.
    expect(manifest.permissions).not.toContain("notifications");
    expect(manifest.optional_permissions).toEqual(USCIS_READING_ENABLED && USCIS_BACKGROUND_READING ? ["notifications"] : undefined);
  });

  it("opens the popup from the toolbar", () => {
    expect((manifest as unknown as { action: { default_popup: string } }).action.default_popup).toBe("popup.html");
  });

  it("holds one host permission, permtracker.app", () => {
    expect(manifest.host_permissions).toEqual(["https://permtracker.app/*"]);
  });

  it("runs the content script on the listed job sites and nowhere else", () => {
    const matches = manifest.content_scripts.flatMap((c) => c.matches);
    expect(matches).toEqual(SITES.flatMap((s) => s.matches));
    for (const m of matches) {
      expect(m).toMatch(/^https:\/\//);
      expect(m).not.toMatch(/<all_urls>|^\*:|^https:\/\/\*\/|^https:\/\/\*\.com\//);
    }
    expect(JSON.stringify(manifest)).not.toContain("<all_urls>");
  });

  it("never runs on Google or holds access there: its jobs panel is read only on a click, through activeTab", () => {
    expect(JSON.stringify(manifest)).not.toMatch(/google/i);
  });

  it("keeps the store's short description under 133 characters", () => {
    expect(EXTENSION_SUMMARY.length).toBeLessThanOrEqual(132);
    expect(manifest.description).toBe(EXTENSION_SUMMARY);
  });
});

describe("the panel's icons", () => {
  it("are Phosphor's own paths, copied from the installed package", () => {
    const def = readFileSync(join(__dirname, "../../node_modules/@phosphor-icons/react/dist/defs/X.es.js"), "utf8");
    const bold = /"bold",[\s\S]*?d: "([^"]+)"/.exec(def)?.[1];
    expect(bold).toBeTruthy();
    expect(ICONS.x).toBe(bold);
  });

  it("draws the brand mark from the site's own icon file", () => {
    const svg = readFileSync(join(__dirname, "../../public/icon.svg"), "utf8");
    const paths = [...svg.matchAll(/<path fill="#fff"(?: fill-rule="evenodd")? d="([^"]+)"/g)].map((m) => m[1]);
    expect(paths).toEqual([ICONS.markP, ICONS.markT]);
    expect(svg).toContain('rx="24" fill="#2ecc40"');
  });

  it("draws the popup's mark from the same paths", () => {
    const html = readFileSync(join(__dirname, "../src/popup.html"), "utf8");
    const paths = [...html.matchAll(/<path fill="#fff"(?: fill-rule="evenodd")? d="([^"]+)"/g)].map((m) => m[1]);
    expect(paths).toEqual([ICONS.markP, ICONS.markT]);
  });
});
