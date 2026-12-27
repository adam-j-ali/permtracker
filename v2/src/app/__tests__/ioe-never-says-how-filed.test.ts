import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import { sourceFiles } from "../../../test-utils/possessive-on-value";
import { stripComments } from "./sort-marks-and-glyphs.test";

/**
 * A receipt number that starts with IOE is in USCIS's electronic system, whatever way the case was filed
 * (convex/lib/receiptWords.ts has the source). So no page, card, API description or dataset calls these cases online
 * filings, or a service center's numbers paper filings: the words are `withIoeNumbers`, `IOE_NUMBERS` and
 * `CENTER_NUMBERS`. A form that really can be filed online or on paper (a fee, an address, an account) is another
 * subject, and none of these patterns reads it.
 */
const ROOT = process.cwd();

const CLAIMS = [
  // "online I-485s", "online ${form}s", "online cases", "online receipt blocks", "Online (IOE)"
  /\bonline (?:\(IOE\)|(?:I|N)-\d{3}[A-Z]?s\b|\$\{[^}]*\}s\b|cases\b|receipts?\b|blocks?\b|numbers?\b|filings\b)/i,
  // "I-765s filed online in April", "filed online over a year ago", ", filed online"
  /(?:\b(?:I|N)-\d{3}[A-Z]?s|\$\{[^}]*\}s|cases) filed online\b/,
  // "IOE is a receipt filed online", but never "an IOE number doesn't prove a form was filed online"
  /\bIOE\b(?![^.|]{0,60}(?:n't|\bnot)\b)[^.|]{0,60}\b(?:filed online|online filing|online system|filed through)\b/i,
  /\bmonth you filed\b[^.]{0,60}\bonline\b/,
  // "paper receipts", "a paper filing's block", "paper filings only"
  /\bpaper (?:receipts?\b|receipt numbers?\b|blocks?\b|numbers?\b|lockbox\b|day numbers\b|filings(?: only|\W+(?:s )?blocks?| at the service| aren))/i,
];

const claimsIn = (text: string) =>
  text.split("\n").flatMap((line) => CLAIMS.flatMap((p) => p.exec(line)?.[0] ?? []));

/**
 * Lines that hold one of the phrases and are left as they are, each with why. One that no longer holds its phrase fails
 * below, so nothing stays excused after its words change.
 */
const LEFT: Record<string, { why: string; says: RegExp }> = {
  "convex/lib/heldMailWords.ts": { why: "the emails' and the bot's words, until new ones are approved", says: /online and paper numbers alike/ },
  "convex/lib/monthAlerts.ts": { why: "the month follow's emails and the rows that name it, until new words are approved", says: /s filed online in/ },
  "convex/lib/telegramWords.ts": { why: "the bot's words, until new ones are approved", says: /the month you filed it online/ },
  "src/emails/FollowConfirm.tsx": { why: "the month follow's email, shown with those words in its preview", says: /filed online in/ },
  "src/lib/telegramApprovals.ts": { why: "the bot's words, until new ones are approved", says: /paper filings only/ },
  "src/lib/api/changes.ts": { why: "the API's dated history, and the entry that corrects it", says: /online cases/ },
  "src/lib/openData.ts": { why: "the published dataset's own title", says: /USCIS online filings decided/ },
  "src/app/(site)/(public)/terms/page.tsx": { why: "legal text, which names the published dataset", says: /USCIS online filings decided/ },
  "scripts/build_datasets.py": { why: "the published dataset's own title", says: /USCIS online filings decided/ },
  "content/changelog/corrections.mdx": { why: "what the site used to say, quoted, and dated history", says: /rather than the mail/ },
  "content/blog/rule-changes-since-august-2026.mdx": { why: "forms that are filed online, and their deadline", says: /Online filings get no extra day/ },
  "content/changelog/how-far-uscis-has-got.mdx": { why: "dated history", says: /online cases/ },
  "content/changelog/your-receipts-in-the-app.mdx": { why: "dated history", says: /Paper receipts/ },
};

const mdx = (dir: string): string[] =>
  readdirSync(join(ROOT, dir), { recursive: true, encoding: "utf8" }).filter((f) => f.endsWith(".mdx")).map((f) => `${dir}/${f}`);

const FILES = [
  // Another tracker's own words are quoted there.
  ...sourceFiles(ROOT, "src", (p) => p === "src/lib/compare/rivals.ts"),
  ...sourceFiles(ROOT, "convex"),
  ...sourceFiles(ROOT, "sdk/src"),
  ...sourceFiles(ROOT, "extension/src"),
  ...mdx("content"),
  "scripts/build_datasets.py",
];

const read = (f: string) => {
  const text = readFileSync(join(ROOT, f), "utf8");
  return /\.tsx?$/.test(f) ? stripComments(text) : text;
};

describe("an IOE number never says how a case was filed", () => {
  it.each([
    "`About ${about(n)} online ${form}s filed over a year ago are still open.`",
    "IOE is a receipt filed online; the others are paper filings.",
    "Online (IOE) filings only.",
    "`${form} cases filed online in ${label}`",
    "Paper filings at the service centers aren't in these shares yet.",
    "IOE means it was filed online and names none.",
    "Which run the block is in: online receipts or paper lockbox numbers.",
    "Pick the month you filed your I-485 online.",
  ])("catches: %s", (line) => {
    expect(claimsIn(line)).not.toEqual([]);
  });

  it.each([
    "An I-485 filed online costs less than one filed on paper.",
    "An `IOE` number doesn't prove a form was filed online.",
    "I-485s with IOE numbers filed in March 2026",
  ])("leaves alone: %s", (line) => {
    expect(claimsIn(line)).toEqual([]);
  });

  it("no public copy makes the claim", () => {
    expect(FILES.length).toBeGreaterThan(2000);
    const found = FILES.filter((f) => !(f in LEFT)).flatMap((f) => claimsIn(read(f)).map((said) => `${f}: ${said}`));
    expect(found).toEqual([]);
  });

  it("every file left out still holds the words it's left out for", () => {
    for (const [file, { says }] of Object.entries(LEFT)) expect(read(file), file).toMatch(says);
  });
});
