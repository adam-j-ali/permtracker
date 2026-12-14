/**
 * A page with its own social card (an opengraph-image file beside it) must not also name an image in its metadata:
 * an explicit image wins over the file, so the page's own card never showed (Dec 14 2026: /tps, /daca and each state's
 * H-1B ranking shared the site's picture). So the page neither calls withSocialCard nor spreads openGraphBase, the
 * base that carries the site's picture (openGraphBaseNoImage is the one without it).
 */
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = path.join(process.cwd(), "src/app/(site)/(public)");
const folders = (readdirSync(ROOT, { recursive: true }) as string[])
  .filter((f) => /(^|\/)opengraph-image\.tsx$/.test(f))
  .map((f) => path.dirname(f));

describe("pages with their own social card", () => {
  it("finds them", () => {
    expect(folders.length).toBeGreaterThanOrEqual(6);
  });

  it.each(folders)("%s names no other image", (dir) => {
    const page = readFileSync(path.join(ROOT, dir, "page.tsx"), "utf8");
    expect(page).not.toMatch(/withSocialCard\(/);
    expect(page).not.toMatch(/(?<!lib\/)\bopenGraphBase\b(?!NoImage)/);
  });
});
