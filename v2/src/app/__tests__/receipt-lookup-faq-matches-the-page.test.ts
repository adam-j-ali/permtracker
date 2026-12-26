import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

import { RECEIPT_LAST_STATUS_SHOWN } from "@/lib/uscisSample";

/**
 * The receipt lookup's own FAQ (in the page's FAQPage JSON-LD too) answers "Does this page show my case status?" the
 * way the page behaves. Since Nov 25 2026 the page shows the last status our sample saw for a typed receipt, and a
 * queued card for one it hasn't read, yet the answer still said "No. It reads what the receipt number encodes."
 */
const PAGE = readFileSync("src/app/(site)/(public)/uscis-case-status/page.tsx", "utf8").replace(/\s+/g, " ");
const answer = (() => {
  const at = PAGE.indexOf('q: "Does this page show my case status?"');
  return PAGE.slice(at, PAGE.indexOf("}, {", at));
})();

describe("the receipt lookup's FAQ says what the page shows", () => {
  it("finds the question", () => {
    expect(answer).toContain("Does this page show my case status?");
  });

  it("answers yes, from the sample, while the page shows the sample's status", () => {
    expect(RECEIPT_LAST_STATUS_SHOWN).toBe(true);
    expect(answer).toContain("RECEIPT_LAST_STATUS_SHOWN ?");
    expect(answer).toMatch(/RECEIPT_LAST_STATUS_SHOWN \? "Yes\. For a receipt in our large sample,/);
    expect(answer).toContain("the last status we saw and the day we saw it");
  });

  it("keeps the no for a page that shows no status, and still sends people to USCIS for today's answer", () => {
    expect(answer).toContain(': "No. It reads what the receipt number encodes.');
    expect(answer.match(/USCIS Case Status Online answers every receipt/g)?.length).toBe(2);
  });
});
