import { readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

/**
 * The words approved for the API's receipt lookup, word for word, each in the part it belongs to. They go live before
 * the lookup does (RECEIPT_LOOKUP_API_OPEN), so a line cut or reworded fails here first.
 */
const read = (page: string) =>
  readFileSync(join(process.cwd(), `src/app/(site)/(public)/${page}/page.tsx`), "utf8")
    .replace(/<a [^>]*>|<\/a>/g, "")
    .replace(/\{" "\}/g, " ")
    .replace(/&apos;|&rsquo;|\u2019/g, "'")
    .replace(/\s+/g, " ");

const POLICY = read("privacy");
const TERMS = read("api-terms");

/** What stands between a heading and the next one of either kind. */
function under(page: string, heading: string): string {
  const at = page.indexOf(heading);
  expect(at, heading).toBeGreaterThan(-1);
  const rest = page.slice(at + heading.length);
  const next = rest.search(/<h[23] |<Section id=/);
  return next < 0 ? rest : rest.slice(0, next);
}

describe("the receipt lookup's words", () => {
  it.each([
    [POLICY, ">What we store</h3>", "A receipt number is published only as Our sample of USCIS cases describes, and we never sell it or hand out a list of the numbers people look up."],
    [POLICY, 'id="uscis-sample"', "Someone with a key to our API, or an AI assistant connected with a key or to an account, can ask the same about one receipt number at a time. The answer gives the form, the last status we saw and its dates, and the month USCIS received the case. It holds no name, and it doesn't repeat the number. We don't keep the number asked about, and asking doesn't add it to our sample. We count only how many lookups each account makes in a day. If you ask through an AI assistant, the company that runs it also receives the number and the answer, under its own privacy policy."],
    [POLICY, "> API Keys </h3>", "For receipt lookups we also count how many the account made that day, never which numbers, and keep that count for 90 days."],
    [TERMS, 'title="3. Limits"', "Each plan also limits how many USCIS receipt numbers your account may look up in a day, one in each request."],
    [TERMS, 'title="5. What you may not do"', "Look up a USCIS receipt number unless it is your own case, or its owner has asked you to check it, or use receipt lookups to walk ranges of numbers or to build a list of cases."],
    [TERMS, 'title="6. The data"', "A receipt lookup returns the last status we saw on USCIS's public Case Status page. It may be out of date, and USCIS's own page is the authority. Where you show it, you must show the day we checked it."],
  ])("stands in its part: %#", (page, heading, text) => {
    expect(under(page, heading)).toContain(text);
  });

  it("dates both pages for them, or later", () => {
    for (const [page, label] of [[POLICY, "Last Updated"], [TERMS, "Effective Date"]] as const) {
      const day = new RegExp(`${label}: ([A-Z][a-z]+ \\d{1,2}, \\d{4})`).exec(page)?.[1];
      expect(Date.parse(day!), label).toBeGreaterThanOrEqual(Date.parse("December 25, 2026"));
    }
  });
});
