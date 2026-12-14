import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * The publishing polish, held in place: the mechanical half of the polish checklist, read from the source.
 * Each block names the rule it holds. The rendered half (nothing runs past a phone's edge, buttons stay on one line)
 * is the phone sweep's (scripts/phone_sweep.mjs).
 */

const SRC = resolve(__dirname, "..", "..");
const read = (rel: string) => readFileSync(join(SRC, rel), "utf8");
const stripCssComments = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, "");

const STYLESHEETS = ["app/globals.css", "app/calendar.css", "components/iso/iso.css"];

function walk(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (name === "node_modules" || name === "__tests__" || name === "emails" || name === "remotion") continue;
    if (statSync(p).isDirectory()) walk(p, out);
    else if (/\.tsx?$/.test(name) && !/\.(test|stories)\.tsx?$/.test(name)) out.push(p);
  }
  return out;
}

const FILES = walk(SRC).map((p) => ({ rel: relative(SRC, p), src: readFileSync(p, "utf8") }));

describe("the source scan", () => {
  it("read the source tree", () => {
    // Without this a broken walk reports every rule clean.
    expect(FILES.length).toBeGreaterThan(800);
  });
});

describe("a zero in mono never reads as the letter O", () => {
  const css = stripCssComments(read("app/globals.css"));

  it("gives the mono family the slashed-zero feature in the theme, so font-mono, @apply and code get it", () => {
    expect(css).toMatch(/--font-mono--font-feature-settings:\s*"zero";/);
  });

  it("sets the feature beside every rule that names the mono family by hand", () => {
    const missing: string[] = [];
    for (const sheet of STYLESHEETS) {
      const src = stripCssComments(read(sheet));
      for (const m of src.matchAll(/([^{}]+)\{([^{}]*font-family:\s*var\(--font-mono\)[^{}]*)\}/g)) {
        if (!/font-feature-settings:\s*"zero"/.test(m[2]!)) missing.push(`${sheet}: ${m[1]!.trim()}`);
      }
    }
    expect(missing).toEqual([]);
  });

  it("finds the hand-set mono rules it checks", () => {
    // Guards the pattern above: a rewrite of the stylesheet that it no longer matches would pass it empty.
    const found = STYLESHEETS.flatMap((s) => [...stripCssComments(read(s)).matchAll(/font-family:\s*var\(--font-mono\)/g)]);
    expect(found.length).toBeGreaterThan(8);
  });
});

describe("a full-height screen is measured with a phone's toolbars showing (svh)", () => {
  // The signed-in shell still uses min-h-screen; it moves to min-h-svh with the next change to that file.
  const PENDING = new Set(["app/(authenticated)/layout.tsx"]);
  // The header's backing reaches up behind an in-app browser's bar and a rubber-band pull: taller is the point there.
  const TALLER_THAN_ANY_SCREEN = new Set(["components/layout/SiteHeader.tsx: before:h-screen"]);

  it("uses min-h-svh, never the screen-height classes that measure past the toolbars", () => {
    const hits = FILES.flatMap(({ rel, src }) =>
      [...src.matchAll(/(?<=["'`\s])(?:[\w-]+:)*(?:min-|max-)?h-screen(?=["'`\s])/g)].map((m) => `${rel}: ${m[0]}`),
    ).filter((h) => !PENDING.has(h.split(": ")[0]!) && !TALLER_THAN_ANY_SCREEN.has(h));
    expect(hits).toEqual([]);
  });

  it("finds the screen-height class in the file still waiting for it", () => {
    // Guards the pattern above: once the signed-in shell moves to svh, this fails and PENDING empties.
    const shell = FILES.find((f) => f.rel === "app/(authenticated)/layout.tsx")!.src;
    expect(shell).toMatch(/\bmin-h-screen\b/);
  });

  it("follows any 100vh with 100svh in the same rule, so a browser that knows svh uses it", () => {
    const hits: string[] = [];
    for (const sheet of STYLESHEETS) {
      for (const m of stripCssComments(read(sheet)).matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
        if (/:\s*100vh\b/.test(m[2]!) && !/100svh/.test(m[2]!)) hits.push(`${sheet}: ${m[1]!.trim()}`);
      }
    }
    for (const { rel, src } of FILES) {
      for (const m of src.matchAll(/[^"'`{};]*\b100vh\b[^"'`}]*/g)) {
        if (!/100svh/.test(m[0])) hits.push(`${rel}: ${m[0].trim().slice(0, 80)}`);
      }
    }
    expect(hits).toEqual([]);
  });
});
