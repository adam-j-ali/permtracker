import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

/**
 * A section heading takes SECTION_TITLE, CARD_TITLE or BAND_TITLE (src/lib/pageTitle.ts), and a select or a search box
 * with its own border takes FIELD_BOX (src/lib/fieldBox.ts). One typed by hand drifts, and there were four sizes of
 * heading and 74 looks of select before these.
 */
const SRC = join(process.cwd(), "src");

/** The headings drawn their own way, each with its reason. */
const OWN_HEADING: Record<string, string> = {
  "app/(site)/(public)/press/page.tsx": "kept as built",
  "components/home/FirmSiteSection.tsx": "kept as built",
  "components/scroll/StageBand.tsx": "a stage beside a moving drawing, sized to its column",
  "lib/content/mdx-components.tsx": "a heading inside an article's text",
};

/** The boxes drawn their own way, each with its reason. */
const OWN_BOX: Record<string, string> = {
  "components/admin/InlineEdit.tsx": "edits a table's cell in place",
  "components/forms/SelectInput.tsx": "the case form's select, matched to the Input part beside it",
  "components/search/SiteSearch.tsx": "the search box in the header's own bar",
};

/** An opening tag from its `<`, to the `>` that ends it: one inside braces or quotes doesn't. */
function tagAt(code: string, start: number): string {
  let depth = 0;
  let quote = "";
  for (let i = start; i < code.length; i++) {
    const c = code[i]!;
    if (quote) {
      if (c === quote) quote = "";
    } else if (c === '"' || c === "`") quote = c;
    else if (c === "{") depth++;
    else if (c === "}") depth--;
    else if (c === ">" && depth === 0) return code.slice(start, i + 1);
  }
  return code.slice(start);
}

const tags = (code: string, name: string) => [...code.matchAll(new RegExp(`<${name}\\b`, "g"))].map((m) => tagAt(code, m.index));

function typedHeadings(source: string): string[] {
  return tags(source, "h2").filter((t) => /\btext-(xl|2xl|3xl)\b/.test(t));
}

/** A select or a search box with a border and without the shared look, its class read through a constant of the file. */
function typedBoxes(source: string): string[] {
  const boxes = [...tags(source, "select"), ...tags(source, "input").filter((t) => t.includes('type="search"'))];
  return boxes.filter((tag) => {
    const names = tag.slice(tag.indexOf("className")).match(/\b[A-Z][A-Z_]+\b|\b\w+Cls\b|\bcls\b/g) ?? [];
    const defined = names.map((n) => source.match(new RegExp(`const ${n}\\b[^;]*;`))?.[0] ?? "").join(" ");
    const look = `${tag} ${defined}`;
    return /\bborder(-2)? /.test(look) && !look.includes("FIELD_BOX");
  });
}

const files = readdirSync(SRC, { recursive: true, encoding: "utf8" })
  .filter((f) => f.endsWith(".tsx") && !f.includes("__tests__") && !f.includes(".stories.") && !f.includes(".test."))
  .map((file) => ({ file, source: readFileSync(join(SRC, file), "utf8") }));
const headings = files.filter((f) => typedHeadings(f.source).length > 0).map((f) => f.file);
const boxes = files.filter((f) => typedBoxes(f.source).length > 0).map((f) => f.file);

describe("section headings, selects and search boxes have one look", () => {
  it("every section heading takes a shared class", () => {
    expect(headings.filter((f) => !(f in OWN_HEADING))).toEqual([]);
  });

  it("every select and search box with a border takes the shared look", () => {
    expect(boxes.filter((f) => !(f in OWN_BOX))).toEqual([]);
  });

  it("lists nothing that has stopped drawing its own", () => {
    expect(Object.keys(OWN_HEADING).filter((f) => !headings.includes(f))).toEqual([]);
    expect(Object.keys(OWN_BOX).filter((f) => !boxes.includes(f))).toEqual([]);
  });

  it("sees one typed by hand, straight or through a constant", () => {
    expect(typedHeadings('<h2 className="font-heading text-2xl font-bold">')).toHaveLength(1);
    expect(typedHeadings("<h2 className={SECTION_TITLE}>")).toHaveLength(0);
    expect(typedBoxes('<select onChange={(e) => go(e)} className="min-h-11 border-2 border-input">')).toHaveLength(1);
    expect(typedBoxes('const SELECT = "border-2 border-input";\n<select className={SELECT}>')).toHaveLength(1);
    expect(typedBoxes("const SELECT = FIELD_BOX;\n<select className={SELECT}>")).toHaveLength(0);
  });
});
