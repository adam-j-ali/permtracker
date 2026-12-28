/**
 * Every box a person types words into holds a limit the server holds too: a `maxLength`, the fields a `useCharLimit`
 * spreads on it, or a `<CharLimit>` round it (which also says when it's nearly full). A box without one takes a
 * megabyte, and a paste is cut with no word. Boxes read-only or disabled, password boxes and number boxes aren't typed
 * into as text; the few others that are left out are listed here, each with its reason.
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";

import ts from "typescript";
import { describe, expect, it } from "vitest";

const ROOT = join(__dirname, "..", "..", "..");

/** The elements that draw a text box, `AuthField` and the command palettes' own among them. */
const BOXES = /^(?:input|textarea|Input|Textarea|AuthField|CommandInput|Command\.Input)$/;
/** The input types that take words; a type that isn't written in the source is judged as if it did. */
const TEXT_TYPES = new Set(["text", "search", "email", "url", "tel"]);

/** By file, and the attribute that tells the box apart. */
const EXEMPT: Record<string, string> = {
  "src/app/(site)/(public)/contact/ContactForm.tsx|name=website": "the honeypot: no person sees it",
  "src/components/reviews/ReviewForm.tsx|name=website": "the honeypot: no person sees it",
  "src/components/search/RecordFilters.tsx|type={type}": "a date or month picked in the browser's own box",
  "src/components/ui/input.tsx|{...props}": "the shared box: each use of it is judged where it's used",
  "src/components/ui/password-input.tsx|{...props}": "a password box, shown as text only while its eye is held open",
  "src/components/ui/textarea.tsx|{...props}": "the shared box: each use of it is judged where it's used",
};

function files(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) {
      if (name !== "__tests__" && name !== "node_modules") files(p, out);
    } else if (name.endsWith(".tsx") && !/\.(test|stories)\.tsx$/.test(name)) out.push(p);
  }
  return out;
}

interface Box {
  line: number;
  keys: string[];
  held: boolean;
}

function boxes(file: string, source: string): Box[] {
  const sf = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const found: Box[] = [];
  const walk = (node: ts.Node) => {
    if ((ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) && BOXES.test(node.tagName.getText(sf))) {
      const attrs = node.attributes.properties;
      const attr = (name: string) => attrs.filter(ts.isJsxAttribute).find((a) => a.name.getText(sf) === name);
      /** A string written in the source, `null` when the attribute is absent, `undefined` when it's worked out. */
      const written = (name: string) => {
        const init = attr(name)?.initializer;
        if (!attr(name)) return null;
        return init && ts.isStringLiteral(init) ? init.text : undefined;
      };
      const spreads = attrs.filter(ts.isJsxSpreadAttribute).map((a) => a.expression.getText(sf));
      /** Set bare or to `true`: a box that's never typed into. */
      const always = (name: string) => {
        const init = attr(name)?.initializer;
        return Boolean(attr(name)) && (!init || init.getText(sf) === "{true}");
      };
      const type = written("type");
      const takesWords = type === null || type === undefined || TEXT_TYPES.has(type);
      const password = written("component") === "password";
      if (takesWords && !password) {
        const element = ts.isJsxOpeningElement(node) ? node.parent : node;
        const wrapped = ts.isJsxElement(element.parent) && element.parent.openingElement.tagName.getText(sf) === "CharLimit";
        const name = written("name");
        found.push({
          line: sf.getLineAndCharacterOfPosition(node.getStart(sf)).line + 1,
          keys: [
            ...(name ? [`name=${name}`] : []),
            ...(type === undefined ? [`type=${attr("type")?.initializer?.getText(sf)}`] : []),
            ...spreads.map((s) => `{...${s}}`),
          ],
          held:
            Boolean(attr("maxLength")) ||
            spreads.some((s) => s.endsWith(".fieldProps")) ||
            wrapped ||
            always("readOnly") ||
            always("disabled"),
        });
      }
    }
    ts.forEachChild(node, walk);
  };
  walk(sf);
  return found;
}

describe("text boxes", () => {
  const all = files(join(ROOT, "src")).flatMap((f) => {
    const file = relative(ROOT, f);
    return boxes(file, readFileSync(f, "utf8")).map((b) => ({ ...b, file }));
  });
  const exemptionsOf = (b: (typeof all)[number]) => b.keys.map((k) => `${b.file}|${k}`).filter((k) => k in EXEMPT);

  it("each hold a limit, but for the ones listed with a reason", () => {
    expect(all.filter((b) => !b.held && exemptionsOf(b).length === 0).map((b) => `${b.file}:${b.line}`)).toEqual([]);
  });

  it("list no exemption that no box needs", () => {
    const used = new Set(all.filter((b) => !b.held).flatMap(exemptionsOf));
    expect(Object.keys(EXEMPT).filter((k) => !used.has(k))).toEqual([]);
  });

  it("are caught without one, and passed with one", () => {
    expect(all.length).toBeGreaterThan(100);
    const unheld = (jsx: string) => boxes("x.tsx", `const x = ${jsx};`).filter((b) => !b.held).length;
    for (const jsx of ['<input type="search" />', "<textarea />", "<Input />", "<input disabled={busy} />", '<AuthField type="email" />']) {
      expect(unheld(jsx), jsx).toBe(1);
    }
    for (const jsx of [
      "<input maxLength={9} />",
      "<input {...limit.fieldProps} />",
      "<CharLimit max={9}><textarea /></CharLimit>",
      "<input readOnly />",
      '<input type="password" />',
      '<AuthField component="password" />',
    ]) {
      expect(unheld(jsx), jsx).toBe(0);
    }
  });
});
