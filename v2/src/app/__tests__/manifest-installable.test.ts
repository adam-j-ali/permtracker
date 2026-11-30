/**
 * The manifest meets the browsers' install criteria, and every file it names is the size it says.
 *
 * Chromium (Chrome, Edge, Samsung Internet) installs a site whose manifest has a name or short_name, a 192px and
 * a 512px icon, a start_url, a display of standalone, fullscreen, minimal-ui or window-controls-overlay, and no
 * prefer_related_applications (web.dev/articles/install-criteria; MDN, "Making PWAs installable"). Its richer
 * install window shows screenshots: a narrow one on a phone, a wide one on a computer, each edge 320 to 3840px and
 * the long edge at most 2.3 times the short one.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import manifest from "@/app/manifest";
import { PAGE_NAMES } from "@/lib/siteMap";

const PUBLIC = join(__dirname, "..", "..", "..", "public");

/** A PNG's or a lossy WebP's own width and height, read from its header. */
function pixelSize(src: string): [number, number] {
  const buf = readFileSync(join(PUBLIC, src.replace(/^\//, "")));
  if (buf.subarray(1, 4).toString("ascii") === "PNG") return [buf.readUInt32BE(16), buf.readUInt32BE(20)];
  if (buf.subarray(0, 4).toString("ascii") === "RIFF" && buf.subarray(12, 16).toString("ascii") === "VP8 ") {
    return [buf.readUInt16LE(26) & 0x3fff, buf.readUInt16LE(28) & 0x3fff];
  }
  throw new Error(`${src}: not a PNG or a lossy WebP`);
}

const m = manifest();

describe("the web app manifest", () => {
  it("names the app, opens /start and keeps the identity existing installs have", () => {
    expect(m.name).toBe("PERM Tracker");
    expect(m.short_name).toBe("PERM Tracker");
    expect(m.start_url).toBe("/start");
    // With no id a browser takes the start_url as the app's identity; naming it keeps every install the same app.
    expect(m.id).toBe("/start");
    expect(m.scope).toBe("/");
    expect(m.display).toBe("standalone");
    expect("prefer_related_applications" in m).toBe(false);
  });

  it("carries a 192px and a 512px icon for any use, and both as maskable", () => {
    const icons = m.icons ?? [];
    for (const purpose of ["any", "maskable"]) {
      for (const size of ["192x192", "512x512"]) {
        expect(icons.some((i) => i.sizes === size && (i.purpose ?? "any") === purpose), `${size} ${purpose}`).toBe(true);
      }
    }
  });

  it("names files whose pixels match the sizes it gives", () => {
    for (const f of [...(m.icons ?? []), ...(m.screenshots ?? [])]) {
      const [w, h] = pixelSize(f.src);
      expect(`${w}x${h}`, f.src).toBe(f.sizes);
    }
  });

  it("shows a phone screenshot and a computer one, inside Chromium's limits", () => {
    const shots = m.screenshots ?? [];
    expect(shots.map((s) => s.form_factor).sort()).toEqual(["narrow", "wide"]);
    for (const s of shots) {
      const [w, h] = pixelSize(s.src);
      expect(Math.min(w, h), s.src).toBeGreaterThanOrEqual(320);
      expect(Math.max(w, h), s.src).toBeLessThanOrEqual(3840);
      expect(Math.max(w, h) / Math.min(w, h), s.src).toBeLessThanOrEqual(2.3);
      expect(s.form_factor === "wide" ? w > h : h > w, s.src).toBe(true);
      expect(s.label?.length, s.src).toBeGreaterThan(10);
    }
  });

  it("offers shortcuts to real pages, under their own names", () => {
    for (const s of m.shortcuts ?? []) expect(s.name, s.url).toBe(PAGE_NAMES.get(s.url));
    expect((m.shortcuts ?? []).length).toBeGreaterThan(0);
  });
});
