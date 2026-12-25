import { readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import { MS_PER_DAY } from "@convex/lib/time";
import { RECEIPT_DATE_ALERT_OPEN } from "@convex/lib/receiptDateOpen";
import { receiptHistoryOn } from "@convex/lib/uscisReceiptHistory";
import { UNCONFIRMED_WATCH_DAYS, WATCH_AFTER_FINAL_MS } from "@convex/lib/uscisWatch";

/**
 * The receipt-alerts section of the Privacy Policy and the tables behind the beta (convex/schema.ts:
 * uscisWatches, uscisReceipts) say the same thing. A field the policy doesn't name is a policy that is wrong, and
 * a number typed into the policy that the code doesn't keep is a promise nobody holds, so both are read here.
 */
const ROOT = join(__dirname, "..", "..", "..");
const read = (rel: string) => readFileSync(join(ROOT, rel), "utf8");

/** The top-level fields of one table in convex/schema.ts. */
function fieldsOf(table: string): string[] {
  const schema = read("convex/schema.ts");
  const start = schema.indexOf(`  ${table}: defineTable({`);
  expect(start, `${table} in the schema`).toBeGreaterThan(0);
  const end = schema.indexOf("\n  })", start);
  return [...schema.slice(start, end).matchAll(/^ {4}(\w+): v\./gm)].map((m) => m[1]!);
}

const policy = read("src/app/(site)/(public)/privacy/page.tsx");
const section = policy.slice(policy.indexOf('id="uscis-receipt-alerts"'), policy.indexOf('id="changes-to-this-policy"'));

describe("the receipt-alerts section of the Privacy Policy", () => {
  it("sits in the USCIS section, before the next one", () => {
    expect(policy.indexOf('id="uscis-receipt-alerts"')).toBeGreaterThan(policy.indexOf('id="uscis-case-status"'));
    expect(section.length).toBeGreaterThan(500);
  });

  it("names every field the watch keeps, and the watch keeps nothing else", () => {
    // Each field, and the words in the policy that cover it.
    const covered: Record<string, string> = {
      email: "your email address",
      receipt: "the receipt numbers you ask us to watch",
      dolCaseNumber: "a DOL case number if you add one",
      createdAt: "when you signed up",
      source: "", // which of our pages the form was on: ours, not about the person
      confirmedAt: "when you confirmed",
      lastConfirmationSentAt: "", // when we last sent the confirmation: ours, a throttle
      confirmationOwed: "",
      confirmRemindedAt: "", // when the one reminder went: ours, so there's never a second
      lastAlertedStatus: "the status we last emailed you about",
      lastAlertedAt: "",
      // The date USCIS printed when they were last told: written only once the policy names it (receiptDateOpen.ts).
      lastAlertedOn: RECEIPT_DATE_ALERT_OPEN ? "the last one we emailed you about" : "",
      dateToldAt: "",
      alertDue: "",
      sendingAt: "",
      sendingStatus: "",
      sendingOn: "",
      sendingRef: "",
    };
    const fields = fieldsOf("uscisWatches");
    expect(fields.filter((f) => !(f in covered)), "a field the policy doesn't cover").toEqual([]);
    for (const [field, words] of Object.entries(covered)) {
      expect(fields, field).toContain(field);
      if (words) expect(section, field).toContain(words);
    }
  });

  it("names what's kept per receipt, and that table keeps nothing about a person", () => {
    const fields = fieldsOf("uscisReceipts");
    expect(fields.sort()).toEqual(["changedAt", "checkedAt", "finalSince", "form", "group", "notFound", "receipt", "status", "uscisOn", "watchers"].sort());
    // The date under the status is kept only while its own switch is on.
    if (RECEIPT_DATE_ALERT_OPEN) expect(section).toContain("the newest date USCIS prints under that status");
    expect(section).toContain("USCIS&apos;s newest status, when we last checked it");
  });

  it("keeps a receipt's history only behind its own setting, the policy names it, and only these fields", () => {
    // Plan N27 E: each status a watched receipt held, behind the Convex setting USCIS_RECEIPT_HISTORY. The receipt-alerts
    // section names the history and when it goes, so the setting may be turned on.
    expect(fieldsOf("uscisReceiptSteps").sort()).toEqual(["form", "group", "lastSeenAt", "receipt", "seenAt", "status", "uscisOn"].sort());
    expect(receiptHistoryOn(undefined)).toBe(false);
    expect(receiptHistoryOn("")).toBe(false);
    expect(receiptHistoryOn("on")).toBe(true);
    expect(section).toContain("we also keep each status USCIS has shown for it and the day we first saw each one");
    expect(section).toContain("deleted with the receipt when the last person watching it stops");
  });

  it("states the numbers the code keeps", () => {
    expect(UNCONFIRMED_WATCH_DAYS).toBe(30);
    expect(section).toContain(`deleted after ${UNCONFIRMED_WATCH_DAYS} days`);
    expect(WATCH_AFTER_FINAL_MS).toBe(365 * MS_PER_DAY);
    expect(section).toContain("a year after a final decision");
    expect(section).toContain("every hour");
  });

  it("says how to stop, and that a watched receipt is never published or shared as anyone's", () => {
    expect(section).toContain("one-click link that stops the alerts");
    expect(section).toContain("Stopping deletes the receipts");
    expect(section).toContain("We never publish or share the receipts you watch as yours");
    expect(section).toContain("nothing we publish ties a receipt to you or your email address");
    expect(section).toContain("receipt alerts aren&apos;t counted in any figure we publish");
    expect(section).not.toContain("A receipt number is never published or shared");
    expect(section).toContain("never your email address");
  });

  it("says a typed receipt joins the sample, and points at the sample's own part", () => {
    expect(section).toMatch(/A receipt typed into the lookup joins our sample, as\{" "\}<a href="#uscis-sample"/);
    expect(policy).toContain('id="uscis-sample"');
  });

  it("no longer promises alerts that don't exist yet", () => {
    expect(policy).not.toContain("If alerts on USCIS receipts are ever offered");
  });
});

describe("the sample's part of the Privacy Policy (Dec 9 2026)", () => {
  // The approved wording, word for word: the search lists the receipts the sample checked, as the block pages do.
  const APPROVED =
    "We publish totals from this sample and, on each receipt block's page and in our search, the receipt numbers we checked, with the last status we saw for each and the day we saw it. Those pages are kept out of search engines.";
  /** A page's source as its reader sees the words: entities read, lines joined, JSX spacing gone. */
  const words = (src: string) => src.replace(/&apos;/g, "'").replace(/\{" "\}/g, " ").replace(/\s+/g, " ");

  it("names the search as a place the checked receipt numbers are listed, in the approved words", () => {
    const sample = policy.slice(policy.indexOf('id="uscis-sample"'), policy.indexOf('id="uscis-receipt-alerts"'));
    expect(words(sample)).toContain(APPROVED);
  });

  it("is quoted the same way by the pages that repeat it", () => {
    for (const page of ["src/app/(site)/(public)/methodology/page.tsx", "src/app/(site)/(public)/uscis-receipt-blocks/page.tsx"]) {
      expect(words(read(page)), page).toContain(APPROVED);
    }
  });
});
