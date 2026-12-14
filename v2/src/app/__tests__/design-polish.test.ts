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

/** Every JSX opening tag in a file, from `<Name` to its closing `>`, read past the `>` of an arrow in a prop. */
function openingTags(src: string): { at: number; tag: string; text: string }[] {
  const out: { at: number; tag: string; text: string }[] = [];
  for (const m of src.matchAll(/<([A-Za-z][\w.]*)(?=[\s>])/g)) {
    let depth = 0;
    let k = m.index! + m[0].length;
    for (; k < src.length; k++) {
      const c = src[k];
      if (c === "{") depth++;
      else if (c === "}") depth--;
      else if (c === ">" && depth === 0) break;
    }
    out.push({ at: m.index!, tag: m[1]!, text: src.slice(m.index!, k + 1) });
  }
  return out;
}

describe("a control that drops the browser's outline shows focus another way", () => {
  // A replacement the keyboard can see: a ring, an outline, an edge, a fill, an underline, or (a skip link) the
  // element appearing at all. A stretched target rings its ::after (stretched-targets-show-focus.test.ts).
  const SHOWN =
    /(?:focus|focus-visible):(?:(?:after|before):)?(?:ring-|outline-(?!none)|border-|shadow-|bg-|underline|stroke-|not-sr-only)/;
  // Elements the keyboard never lands on by Tab, or that show focus by other means, each with its reason.
  const ALLOWED = new Set([
    // Layers that receive focus only to hand it to their first control.
    "components/ui/popover.tsx: PopoverPrimitive.Content",
    "components/ui/dialog.tsx: DialogPrimitive.Content",
    "components/ui/lightbox.tsx: DialogPrimitive.Content",
    "components/chat/ChatHistory.tsx: DialogPrimitive.Content",
    // cmdk keeps focus in the palette's one field and marks the highlighted option with aria-selected.
    "components/ui/command.tsx: CommandPrimitive.Input",
    "components/ui/command.tsx: CommandPrimitive.Item",
    "components/search/SearchPalette.tsx: Command.Input",
    "components/search/AppSearchPalette.tsx: Command.Input",
    // A state on the map shows its own solid outline while it has focus (the previewed outline drawn last).
    "components/entities/EntityStateMap.tsx: path",
    // The admin's inline editor draws a 2px green edge the whole time it's open, and opens focused.
    "components/admin/InlineEdit.tsx: input",
    "components/admin/InlineEdit.tsx: select",
  ]);

  it("names a visible replacement on the element or a focus-within wrapper", () => {
    const hits: string[] = [];
    for (const { rel, src } of FILES) {
      for (const { at, tag, text } of openingTags(src)) {
        if (!/(?<=["'`\s])(?:[\w-]+:)*outline-(?:none|0)(?=["'`\s])/.test(text)) continue;
        if (SHOWN.test(text) || /tabIndex=\{-1\}/.test(text)) continue;
        // A field inside a box that rings while anything in it has focus.
        if (/focus-within:(?:ring-|outline-(?!none)|border-)/.test(src.slice(Math.max(0, at - 1500), at))) continue;
        const key = `${rel}: ${tag}`;
        if (!ALLOWED.has(key)) hits.push(key);
      }
    }
    expect(hits).toEqual([]);
  });

  it("finds the outline removals it checks", () => {
    // Guards the scan: a pattern that stopped matching would pass every file.
    const removals = FILES.flatMap(({ src }) => openingTags(src).filter((t) => /outline-none/.test(t.text)));
    expect(removals.length).toBeGreaterThan(50);
  });
});

describe("a picked option sticks out without moving", () => {
  const WEIGHT = /(?<=["'`\s])font-(?:thin|extralight|light|normal|medium|semibold|bold|extrabold|black)(?=["'`\s])/g;
  const weights = (s: string) => [...s.matchAll(WEIGHT)].map((m) => m[0]).sort();

  it("gives a choice one weight picked or not, so the choices after it hold their places", async () => {
    const { choiceVariants } = await import("@/components/ui/choice");
    expect(weights(` ${choiceVariants({ on: true })} `)).toEqual(weights(` ${choiceVariants({ on: false })} `));
  });

  it("keeps one weight across a state switch in the rows that sit side by side", () => {
    // Each row of options laid out in a line, and the ternary that styles its picked state.
    const ROWS: [string, RegExp][] = [
      ["components/search/FilterPanel.tsx", /on \? ("[^"]*") : ("[^"]*")/],
      ["components/layout/SiteHeader.tsx", /current \? ("border-primary-text[^"]*") : ("[^"]*")/],
    ];
    for (const [rel, re] of ROWS) {
      const m = re.exec(read(rel));
      expect(m, rel).not.toBeNull();
      expect(weights(m![1]!), rel).toEqual(weights(m![2]!));
    }
  });

  it("reserves a bold label's width where the picked one does turn bold", () => {
    const css = stripCssComments(read("app/globals.css"));
    expect(css).toMatch(/\.steady-bold::after\s*\{[^}]*content:\s*attr\(data-label\);[^}]*font-weight:\s*700;[^}]*visibility:\s*hidden;/);
    expect(read("components/tools/ViewToggle.tsx")).toMatch(/className="steady-bold" data-label=\{o\.label\}/);
  });
});

describe("overlapping pieces fade in as one group", () => {
  const css = stripCssComments(read("app/globals.css"));

  it("fades the review burst's box in, and starts each stacked piece solid", () => {
    expect(css).toMatch(/\.review-burst\s*\{\s*animation:\s*review-burst-in\b/);
    const pieces = /@keyframes review-burst\s*\{\s*0%\s*\{([^}]*)\}/.exec(css)?.[1] ?? "";
    expect(pieces).toMatch(/opacity:\s*1;/);
  });
});

describe("a fade eases in and out, never a straight two-stop ramp", () => {
  /** The stops of each linear-gradient in a mask, split at the top-level commas. */
  const stops = (gradient: string) => {
    const parts: string[] = [];
    let depth = 0;
    let cur = "";
    for (const c of gradient) {
      if (c === "(") depth++;
      if (c === ")") depth--;
      if (c === "," && depth === 0) {
        parts.push(cur.trim());
        cur = "";
      } else cur += c;
    }
    parts.push(cur.trim());
    return parts.filter((p) => !/^to\s/.test(p));
  };

  it("draws every fading mask in the stylesheet with eight or more stops", () => {
    const css = stripCssComments(read("app/globals.css"));
    const masks = [...css.matchAll(/(?<!-)mask-image:\s*linear-gradient\(([^;]*)\);/g)].map((m) => m[1]!);
    expect(masks.length).toBeGreaterThan(2);
    const straight = masks.filter((g) => {
      const s = stops(g);
      const colours = new Set(s.map((p) => p.replace(/\s+[\d.]+%$/, "")));
      return colours.size > 1 && s.length < 8;
    });
    expect(straight).toEqual([]);
  });

  it("keeps fades out of class strings, where a two-stop ramp is the easy thing to type", () => {
    expect(FILES.filter(({ src }) => /\[mask-image:linear-gradient\(/.test(src)).map((f) => f.rel)).toEqual([]);
  });
});

describe("an opening quote mark hangs in the margin", () => {
  it("steps a quotation's first line back by the mark's width, and starts a block inside it on the edge", () => {
    const css = stripCssComments(read("app/globals.css"));
    expect(css).toMatch(/\.hang-quote,\s*\[data-hang-quote\]\s*\{\s*text-indent:\s*-0\.44em;\s*\}/);
    expect(css).toMatch(/\.hang-quote > \*,\s*\[data-hang-quote\] > \*\s*\{\s*text-indent:\s*0;\s*\}/);
  });

  it("hangs every quotation the site types with an opening mark", () => {
    // A blockquote whose first words are a typed &ldquo; carries the class.
    const unhung = FILES.flatMap(({ rel, src }) =>
      openingTags(src)
        .filter((t) => t.tag === "blockquote" && /^\s*(?:&ldquo;|“|")/.test(src.slice(t.at + t.text.length, t.at + t.text.length + 40)))
        .filter((t) => !t.text.includes("hang-quote"))
        .map(() => rel),
    );
    expect(unhung).toEqual([]);
    expect(read("components/tools/PermDeadlineCalculator.tsx")).toMatch(/<blockquote className="hang-quote /);
  });
});

describe("an icon beside text sits on the text's first line", () => {
  // The type scale's sizes and line heights (globals.css), and Tailwind's leading steps.
  const SIZE: Record<string, [number, number]> = {
    "text-xs": [14, 20],
    "text-sm": [14, 20],
    "text-base": [16, 26],
    "text-lg": [18, 28],
    "text-xl": [18, 28],
  };
  const LEAD: Record<string, number> = { "leading-tight": 1.25, "leading-snug": 1.375, "leading-normal": 1.5, "leading-relaxed": 1.625 };
  const has = (cls: string, token: string) => new RegExp(`(?<![\\w-])${token}(?![\\w-])`).test(cls);

  /** Each icon nudged down with mt-* in an items-start row: its offset, and the one that centres it on line one. */
  function nudges(): { at: string; mt: number; want: number }[] {
    const out: { at: string; mt: number; want: number }[] = [];
    for (const { rel, src } of FILES) {
      for (const m of src.matchAll(/<([A-Z]\w*Icon)\b([^>]*?)className="([^"]*)"([^>]*)\/>/g)) {
        const cls = m[3]!;
        const mt = /(?<![\w-])mt-([0-9.]+)(?![\w.])/.exec(cls);
        if (!mt) continue;
        const before = src.slice(Math.max(0, m.index! - 1200), m.index!);
        const row = [...before.matchAll(/<\w+[^<>]*className="([^"]*items-start[^"]*)"/g)].pop()?.[1];
        if (!row) continue;
        const size = Object.keys(SIZE).find((k) => has(row, k));
        if (!size) continue;
        const [font, base] = SIZE[size]!;
        const lead = Object.keys(LEAD).find((k) => has(row, k));
        const line = lead ? font * LEAD[lead]! : base;
        const attrs = m[2]! + m[4]!;
        const sized = /\bsize=\{(\d+)\}/.exec(attrs)?.[1] ?? null;
        const cls4 = /(?<![\w-])(?:size|h)-(\d+(?:\.\d+)?)(?![\w.])/.exec(cls)?.[1] ?? null;
        const icon = sized ? Number(sized) : cls4 ? Number(cls4) * 4 : font;
        out.push({ at: `${rel}: ${m[1]}`, mt: Number(mt[1]) * 4, want: (line - icon) / 2 });
      }
    }
    return out;
  }

  it("nudges each icon to within a pixel or so of centring it on the first line", () => {
    const off = nudges()
      .filter((n) => Math.abs(n.want - n.mt) >= 2)
      .map((n) => `${n.at} (mt ${n.mt}px, wants ${n.want}px)`);
    expect(off).toEqual([]);
  });

  it("finds the nudged icons it checks", () => {
    // Guards the scan: a pattern that stopped matching would pass every row.
    expect(nudges().length).toBeGreaterThan(40);
  });
});

describe("small text is never thin, and never under the 14px floor", () => {
  it("sets no weight under 400, in a class or a stylesheet", () => {
    const classes = FILES.flatMap(({ rel, src }) =>
      [...src.matchAll(/(?<=["'`\s])(?:[\w-]+:)*font-(?:thin|extralight|light|\[(?:100|200|300)\])(?=["'`\s])/g)].map(
        (m) => `${rel}: ${m[0]}`,
      ),
    );
    const sheets = STYLESHEETS.flatMap((s) =>
      [...stripCssComments(read(s)).matchAll(/font-weight:\s*(?:100|200|300|lighter)\b/g)].map((m) => `${s}: ${m[0]}`),
    );
    const inline = FILES.flatMap(({ rel, src }) =>
      [...src.matchAll(/fontWeight[=:]\s*\{?\s*["']?(?:100|200|300)\b/g)].map((m) => `${rel}: ${m[0]}`),
    );
    expect([...classes, ...sheets, ...inline]).toEqual([]);
  });

  it("types no text size under 14px by hand", () => {
    const hits = FILES.flatMap(({ rel, src }) =>
      [...src.matchAll(/(?<=["'`\s])(?:[\w-]+:)*text-\[([\d.]+)(px|rem)\](?=["'`\s])/g)]
        .filter((m) => (m[2] === "rem" ? Number(m[1]) * 16 : Number(m[1])) < 14)
        .map((m) => `${rel}: ${m[0]}`),
    );
    expect(hits).toEqual([]);
  });
});

describe("a button's label stays on one line", () => {
  it("keeps the button's own no-wrap, so a label that doesn't fit shows up as a defect instead of a second line", async () => {
    const { buttonVariants, BUTTON_WRAPS } = await import("@/components/ui/button");
    expect(buttonVariants()).toMatch(/(?<![\w-])whitespace-nowrap(?![\w-])/);
    // The one way to let a label wrap is the named opt-in for a label that's a name or a sentence.
    expect(BUTTON_WRAPS).toContain("whitespace-normal");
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
