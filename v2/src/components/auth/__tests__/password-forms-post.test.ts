/**
 * A press before the page's scripts have run makes the browser send the form itself. With no method that's a GET, which
 * writes every box into the page's address: the password or the code would stay in the history and in every log that
 * keeps addresses. So a form that holds either one posts.
 */
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const HOLDS_A_SECRET = /<PasswordInput|component="password"|type="password"|autoComplete="(?:current-password|new-password|one-time-code)"/;
/** Each form's own attributes and what's inside it. */
const FORM = /<form\b((?:[^>"{]|"[^"]*"|\{(?:[^{}]|\{(?:[^{}]|\{[^{}]*\})*\})*\})*)>([\s\S]*?)<\/form>/g;

const pages = (readdirSync("src", { recursive: true }) as string[]).filter((f) => f.endsWith(".tsx") && !/__tests__|\.stories\./.test(f)).map((f) => join("src", f));

describe("a form that holds a password or a code", () => {
  it("never sends it in the page's address", () => {
    const held: string[] = [];
    const inTheAddress: string[] = [];
    for (const file of pages) {
      const text = readFileSync(file, "utf8");
      if (!text.includes("<form")) continue;
      for (const [, attributes = "", inside = ""] of text.matchAll(FORM)) {
        if (!HOLDS_A_SECRET.test(inside)) continue;
        held.push(file);
        if (!/\bmethod="post"/.test(attributes)) inTheAddress.push(file);
      }
    }
    // Sign-in, sign-up, the reset, the change of email and the deletion: a pattern that stopped matching fails here.
    expect(held.length).toBeGreaterThanOrEqual(8);
    expect(inTheAddress).toEqual([]);
  });
});
