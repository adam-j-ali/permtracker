import { describe, expect, it } from "vitest";

import { premiumDatasetSchema, premiumLlmsLines } from "@/lib/premiumDataset";
import { premiumLead, premiumLeadSentences, premiumMeasured, premiumReallyTakes, type PremiumClocksDoc, type PremiumFormFigures, type PremiumPeriod } from "@/lib/premiumSample";
import { checkJsonLd } from "@/lib/seo/jsonLdCheck";

/**
 * A premium section's three lead figures, each a share of the clocks watched to the period's last day: met and missed
 * add up to all of them, and within met an approval and a request for evidence (which meets the clock and decides
 * nothing) are counted apart. A part that doesn't add up, or a follow-up of the misses that isn't of the same clocks,
 * is never shown as if it did.
 */
const period = (p: Partial<PremiumPeriod>): PremiumPeriod => ({ days: 15, watched: 0, acted: 0, low: null, high: null, open_past: 0, ...p });
const figures = (f: Partial<PremiumFormFigures>): PremiumFormFigures => ({
  form: "I-129", receipts: 0, clocks: 0, watched: 0, acted: 0, stopped_for_evidence: 0, refunded: 0, set_apart: 0, open: 0,
  ever_stopped: 0, ever_restarted: 0, periods: [period({})], checks: [], refunds_now: { n: 0, oldest: null, median_days: null, over_a_year: 0 },
  ...f,
});
const MISSED = { n: 4, refunded: 1, decided: 3, evidence: 0, closed: 0, waiting: 1, median_days_past: 2 };
// 158 watched to day 15: 127 approved, 27 asked for evidence, 4 missed.
const I129 = figures({
  periods: [period({ watched: 158, acted: 154, approved: 127, denied: 0, evidence: 27, missed: MISSED })],
  decided_in: { cases: 3861, decided: 2070, days: 6, low: 5, high: 7 },
});

describe("premiumLead", () => {
  it("counts an approval apart from a request for evidence, each over every clock watched", () => {
    const lead = premiumLead(I129, 30)!;
    expect(lead.met).toMatchObject({ watched: 158, acted: 154, share: "97%" });
    expect(lead.met!.split).toMatchObject({ approved: 127, evidence: 27, approvedShare: "80%", evidenceShare: "17%", deniedShare: "none" });
  });

  it("counts the missed as the rest of those watched, with what came after them", () => {
    const lead = premiumLead(I129, 30)!;
    expect(lead.missed).toMatchObject({ n: 4, share: "2.5%", after: MISSED });
  });

  it("takes the decided-in day as the night worked it out", () => {
    expect(premiumLead(I129, 30)!.decidedIn).toEqual({ days: 6, low: 5, high: 7, cases: 3861 });
  });

  it("shows no split whose parts don't add up to the clocks met", () => {
    const off = figures({ periods: [period({ watched: 158, acted: 154, approved: 127, denied: 0, evidence: 20 })] });
    expect(premiumLead(off, 30)!.met!.split).toBeNull();
  });

  it("drops a follow-up of the misses that isn't of the same clocks", () => {
    const off = figures({ periods: [period({ watched: 158, acted: 154, approved: 127, denied: 0, evidence: 27, missed: { ...MISSED, n: 5 } })] });
    expect(premiumLead(off, 30)!.missed).toMatchObject({ n: 4, after: null });
  });

  it("shows neither met nor missed under the floor, nor a decided-in day the night couldn't give", () => {
    const few = figures({ periods: [period({ watched: 29, acted: 28 })], decided_in: { cases: 206, decided: 1, days: null, low: null, high: null } });
    expect(premiumLead(few, 30)).toMatchObject({ met: null, missed: null, decidedIn: null });
  });

  it("reads a doc written before the split, with the missed share alone", () => {
    const old = figures({ periods: [period({ watched: 158, acted: 154 })] });
    expect(premiumLead(old, 30)).toMatchObject({ decidedIn: null, met: { share: "97%", split: null }, missed: { n: 4, after: null } });
  });

  it("says the three in one sentence each, in order", () => {
    const s = premiumLeadSentences(premiumLead(I129, 30)!);
    expect(s).toHaveLength(3);
    expect(s[0]).toMatch(/usually decided in about 6 business days \(likely 5 to 7 business days\)/);
    expect(s[1]).toMatch(/met its 15-business-day premium clock on 97% of the 158 .*approved 80%, asked for evidence on 17%/);
    expect(s[2]).toMatch(/missed 2\.5% \(4\): 1 showed the refund, 3 decided since, half of them 2 business days or less past the clock, 1 still waiting/);
  });
});

describe("the premium figures for machines", () => {
  const doc: PremiumClocksDoc = { as_of: "2026-12-21", window_from: "2026-11-25", floor: 30, slack: 5, forms: [I129, figures({ form: "I-140" })] };

  it("gives a form page a valid Dataset node, dated by the night's window, only where the sample supports a figure", () => {
    const node = premiumDatasetSchema("https://permtracker.app", doc, "I-129", "/uscis-processing-times/i-129")!;
    expect(checkJsonLd([node])).toEqual([]);
    expect(node).toMatchObject({ "@type": "Dataset", dateModified: "2026-12-21", temporalCoverage: "2026-11-25/2026-12-21" });
    expect(node.description).toMatch(/November 25, 2026 to December 21, 2026\. A premium I-129 is usually decided in about 6 business days/);
    expect(premiumDatasetSchema("https://permtracker.app", doc, "I-140", "/uscis-processing-times/i-140")).toBeNull();
  });

  it("lists in llms.txt only the forms it has figures for, each with its section's address", () => {
    const lines = premiumLlmsLines(doc, "https://permtracker.app");
    expect(lines).toHaveLength(1);
    expect(lines[0]).toMatch(/^- Premium I-129s, .*\(https:\/\/permtracker\.app\/uscis-processing-times\/i-129#premium-sample\)$/);
  });
});

describe("the premium page's measured answer", () => {
  const doc = { as_of: "2026-12-21", window_from: "2026-11-25", floor: 30, slack: 5, forms: [I129, figures({ form: "I-539" })] } as unknown as PremiumClocksDoc;

  it("gives a form's days and how often USCIS acted in time", () => {
    expect(premiumMeasured(doc, "I-129")).toEqual({ decided: "about 6 business days (likely 5 to 7 business days)", onTime: "97%" });
  });

  it("says nothing for a form it can't time, or before the first night", () => {
    expect(premiumMeasured(doc, "I-539")).toBeNull();
    expect(premiumMeasured(null, "I-129")).toBeNull();
    expect(premiumReallyTakes(null)).toBeNull();
    expect(premiumReallyTakes({ ...doc, forms: [figures({ form: "I-539" })] } as PremiumClocksDoc)).toBeNull();
  });

  it("answers the question with the forms it can time, and the day they were read", () => {
    const { a } = premiumReallyTakes(doc)!;
    expect(a).toContain("A premium I-129 is usually decided in about 6 business days");
    expect(a).not.toContain("I-539");
    expect(a).toMatch(/Read December 21, 2026\.$/);
  });
});
