/**
 * "How long does an NIW take?", answered from USCIS's posted time for I-140 petitions asking for a national interest
 * waiver (subtype 136A-NIW), its premium processing page, and people's reported NIW decisions beside them. The
 * opening line holds 25 words at most, and every question in the FAQ is one the figures answer, worded from them.
 */
import { describe, expect, it } from "vitest";

import { NIW, NIW_POSTED, NIW_PREMIUM, NIW_REPORTED_STEPS, niwFaqs, niwLead, niwReports, reportFigures } from "@/lib/niwTime";
import { officeTimes, type PostedReading } from "@/lib/postedOffices";
import type { StepFigure } from "@/lib/reportedSummary";

const r = (office: string, published: string, months: number, extra: Partial<PostedReading> = {}): PostedReading => ({
  office,
  officeLabel: { NSC: "Nebraska Service Center", SSC: "Texas Service Center", SCD: "Service Center Operations (SCOPS)" }[office] ?? null,
  published,
  months,
  postedText: `${months} Months`,
  requestDate: null,
  ...extra,
});

/** The shape of the real NIW rows: Nebraska and Texas until July 2025, then Service Center Operations alone. */
const NIW_ROWS: PostedReading[] = [
  r("NSC", "2022-03-14", 9),
  r("NSC", "2025-07-28", 18),
  r("SSC", "2022-03-14", 7.5),
  r("SSC", "2025-07-28", 14),
  r("SCD", "2025-09-05", 17.5),
  r("SCD", "2026-11-20", 32, { requestDate: "2023-12-15" }),
];
const NOW = officeTimes(NIW_ROWS, "2026-11-20");
const words = (s: string) => s.trim().split(/\s+/).length;

const step = (id: string, extra: Partial<StepFigure> = {}): StepFigure => ({
  id,
  label: id,
  group: "i140",
  verified: false,
  n: 11,
  windowDays: 365,
  median: 180,
  p25: 60,
  p75: 727,
  before: null,
  allTime: 38,
  months: [],
  ...extra,
});
const REGULAR = step("i140-regular-niw");
const PREMIUM = step("i140-premium-niw", { n: 43, windowDays: 183, median: 63, p25: 61, p75: 157, before: { median: 100, n: 45 } });
const OTHERS = [step("i140-regular", { median: 76 }), step("i140-premium", { median: 16 })];

describe("the NIW's row and premium processing", () => {
  it("reads Form I-140's national interest waiver, and USCIS's 45 business days from its own page with both dates", () => {
    expect(NIW_POSTED).toEqual({ form: "I-140", subtype: "136A-NIW" });
    expect(NIW.posted).toBe(NIW_POSTED);
    expect(NIW_PREMIUM.businessDays).toBe(45);
    expect(NIW_PREMIUM.quote).toBe("adjudicative action to be taken within 45 business days");
    expect(NIW_PREMIUM.source.href).toBe("https://www.uscis.gov/forms/all-forms/how-do-i-request-premium-processing");
    expect(NIW_PREMIUM.source.updated).toBe("2026-11-10");
    expect(NIW_PREMIUM.source.read).toBe("2026-12-29");
  });
});

describe("niwLead", () => {
  it("gives the posted time with its date, and premium processing, in 25 words at most", () => {
    const lead = niwLead(NOW);
    expect(lead).toBe("USCIS posts 32 months for an NIW petition, as of November 20, 2026. With premium processing, it acts within 45 business days.");
    expect(words(lead)).toBeLessThanOrEqual(25);
  });

  it("still answers premium processing with no posting, in 25 words at most", () => {
    expect(niwLead(null)).toBe("How long USCIS takes with an NIW petition, from its own posted times. With premium processing, it acts within 45 business days.");
    expect(words(niwLead(null))).toBeLessThanOrEqual(25);
    expect(niwLead(officeTimes(NIW_ROWS, "2026-12-15"))).toBe(
      "USCIS's December 15, 2026 posting prints no time for NIW petitions. With premium processing, it acts within 45 business days.",
    );
  });
});

describe("niwReports", () => {
  it("picks the two NIW steps people report, and leaves out a step too thin for a figure", () => {
    expect(NIW_REPORTED_STEPS).toEqual(["i140-regular-niw", "i140-premium-niw"]);
    expect(niwReports([...OTHERS, PREMIUM, REGULAR]).map((s) => s.id)).toEqual(["i140-regular-niw", "i140-premium-niw"]);
    expect(niwReports([...OTHERS, step("i140-regular-niw", { median: null, p25: null, p75: null, n: 3, windowDays: null }), PREMIUM]).map((s) => s.id)).toEqual([
      "i140-premium-niw",
    ]);
    expect(niwReports([])).toEqual([]);
  });
});

describe("reportFigures", () => {
  it("labels each as people's reports, with its median, its count, its window and its move", () => {
    expect(reportFigures([REGULAR, PREMIUM])).toEqual([
      { id: "i140-regular-niw", label: "People's reports, without premium", value: "180 days", note: "typical time over 11 approved in the last 12 months", trend: null },
      {
        id: "i140-premium-niw",
        label: "People's reports, with premium",
        value: "63 days",
        note: "typical time over 43 approved in the last 6 months, against the 6 months before",
        trend: { text: "37 days faster", dir: "down", tone: "good" },
      },
    ]);
  });
});

describe("niwFaqs", () => {
  const faqs = niwFaqs(NOW, [REGULAR, PREMIUM]);
  const answer = (q: RegExp) => faqs.find((f) => q.test(f.q))?.a;

  it("answers how long, from the posting, with what the figure means", () => {
    expect(answer(/^How long does an NIW take at USCIS/)).toBe(
      "USCIS posts 32 months for NIW petitions at Service Center Operations (SCOPS) in its November 20, 2026 posting: the time within which it finished 8 in 10 of the NIW petitions it decided over the past six months.",
    );
  });

  it("answers what people report next, labelled as their own, beside USCIS's figure", () => {
    expect(faqs[1]!.q).toBe("How long do people say their NIW took?");
    expect(faqs[1]!.a).toBe(
      "The typical NIW petition people reported took 180 days from filing to approval without premium processing (11 approved in the last 12 months), and 63 days with it (43 approved in the last 6 months, counted from the day premium processing was asked for, when that came after filing). Self-reported, beside USCIS's own figure, never in place of it.",
    );
    const one = niwFaqs(NOW, [PREMIUM]).find((f) => /people say/.test(f.q))!.a;
    expect(one).toBe(
      "The typical NIW petition people reported took 63 days from filing to approval with premium processing (43 approved in the last 6 months, counted from the day premium processing was asked for, when that came after filing). Self-reported, beside USCIS's own figure, never in place of it.",
    );
    expect(niwFaqs(NOW, []).some((f) => /people say/.test(f.q))).toBe(false);
  });

  it("answers premium processing from USCIS's page, with the day USCIS updated it", () => {
    const a = answer(/premium processing take/)!;
    expect(a).toContain("within 45 business days of receiving Form I-907");
    expect(a).toContain("for an NIW petition");
    expect(a).toContain("updated November 10, 2026");
  });

  it("answers which way the time moved, when a petition can be asked about, and the move to one office", () => {
    expect(answer(/going up or down/)).toBe(
      "Up. USCIS's posted time at Service Center Operations (SCOPS) went from 17.5 months in its September 5, 2025 posting to 32 months in its November 20, 2026 posting.",
    );
    expect(answer(/When can I ask USCIS/)).toBe(
      "USCIS takes a question about an NIW petition it received before December 15, 2023: the case inquiry date in its November 20, 2026 posting for Service Center Operations (SCOPS).",
    );
    expect(answer(/each service center/)).toBe(
      "Not since its September 5, 2025 posting: USCIS posts one time for NIW petitions, under Service Center Operations (SCOPS). Until its July 28, 2025 posting, the Nebraska Service Center and the Texas Service Center each posted their own.",
    );
  });

  it("asks only what the figures answer", () => {
    expect(niwFaqs(null, []).map((f) => f.q)).toEqual(["How long does NIW premium processing take?"]);
    expect(niwFaqs(null, [REGULAR]).map((f) => f.q)).toEqual(["How long do people say their NIW took?", "How long does NIW premium processing take?"]);
    expect(faqs.map((f) => f.q)).toEqual([
      "How long does an NIW take at USCIS?",
      "How long do people say their NIW took?",
      "How long does NIW premium processing take?",
      "Is the NIW processing time going up or down?",
      "When can I ask USCIS about my NIW petition?",
      "Does each service center post its own NIW time?",
    ]);
  });
});
