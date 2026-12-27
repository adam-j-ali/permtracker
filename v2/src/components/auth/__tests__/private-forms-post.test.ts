/**
 * A form that holds a password, a code or an email address names method="post", so the browser never has to write its
 * boxes into an address. Read from the source, so a new form is caught.
 */
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const HOLDS_SOMETHING_PRIVATE = new RegExp(
  [
    "<PasswordInput",
    'component="password"',
    'type="(?:password|email)"',
    'autoComplete="(?:current-password|new-password|one-time-code|email)"',
    // The email box every alert form shares (components/alerts/AlertParts.tsx).
    "<EmailField\\b",
    "<AlertSend\\b",
    // A plain text box that takes a code or an address. (A state's code in a menu isn't one.)
    "<[iI]nput\\b[^>]*\\bvalue=\\{(?:code|email|confirmEmail)\\}",
  ].join("|"),
);

/** Each form in a file: its own attributes, and what's inside it. The tag ends at the first ">" outside every brace. */
function formsIn(text: string): { attributes: string; inside: string }[] {
  return [...text.matchAll(/<form\b/g)].map(({ index }) => {
    let end = index + 5;
    for (let depth = 0; end < text.length && !(depth === 0 && text[end] === ">"); end += 1) {
      if (text[end] === "{") depth += 1;
      if (text[end] === "}") depth -= 1;
    }
    return { attributes: text.slice(index, end), inside: text.slice(end, text.indexOf("</form>", end)) };
  });
}

const inTheAddress = (text: string) =>
  formsIn(text).filter((form) => HOLDS_SOMETHING_PRIVATE.test(form.inside) && !/\bmethod="post"/.test(form.attributes));

const files = (readdirSync("src", { recursive: true }) as string[])
  .filter((f) => f.endsWith(".tsx") && !/__tests__|\.stories\./.test(f))
  .map((f) => join("src", f));

describe("a form that holds a password, a code or an email address", () => {
  it("never sends it in the page's address", () => {
    const texts = files.map((file) => ({ file, text: readFileSync(file, "utf8") }));
    // Sign-in, sign-up, the reset, Settings and every email alert: a rule that stopped matching fails here.
    const held = texts.flatMap(({ text }) => formsIn(text).filter((form) => HOLDS_SOMETHING_PRIVATE.test(form.inside)));
    expect(held.length).toBeGreaterThanOrEqual(30);
    expect(texts.filter(({ text }) => inTheAddress(text).length > 0).map(({ file }) => file)).toEqual([]);
  });

  it("is caught however its tag is written", () => {
    const box = '<input type="email" />';
    expect(inTheAddress(`<form onSubmit={(e) => { if (a > b) { void send({ e }); } }}>${box}</form>`)).toHaveLength(1);
    expect(inTheAddress(`<form method="get">${box}</form>`)).toHaveLength(1);
    expect(inTheAddress(`<form\n  method="post"\n  onSubmit={(e) => void send(e)}\n>${box}</form>`)).toEqual([]);
    expect(inTheAddress('<form action="/find"><input name="q" /></form>')).toEqual([]);
  });
});
