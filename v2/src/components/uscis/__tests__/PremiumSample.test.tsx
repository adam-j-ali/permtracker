import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";

import type { PremiumClocksDoc, PremiumFormFigures } from "@/lib/premiumSample";

/** The nightly figures as the Dec 14 2026 load worked them out, trimmed to what the section reads. */
const form = (f: Partial<PremiumFormFigures> & { form: PremiumFormFigures["form"] }): PremiumFormFigures => ({
  receipts: 0, clocks: 0, watched: 0, acted: 0, stopped_for_evidence: 0, refunded: 0, set_apart: 0, open: 0,
  ever_stopped: 0, ever_restarted: 0, periods: [{ days: 15, watched: 0, acted: 0, low: null, high: null, open_past: 0 }],
  checks: [{ days: 5, watched: 0, acted: 0 }, { days: 10, watched: 0, acted: 0 }],
  refunds_now: { n: 0, oldest: null, median_days: null, over_a_year: 0 }, ...f,
});
const DOC: PremiumClocksDoc = {
  as_of: "2026-12-14",
  window_from: "2026-11-25",
  floor: 30,
  slack: 5,
  forms: [
    form({ form: "I-129", receipts: 8307, watched: 2664, checks: [{ days: 5, watched: 1558, acted: 633 }, { days: 10, watched: 161, acted: 136 }] }),
    form({ form: "I-140", receipts: 22, refunds_now: { n: 21, oldest: "2023-05-16", median_days: 536, over_a_year: 14 } }),
  ],
};
/** The Dec 21 2026 figures with the period split and the misses followed (the I-129 as worked out from the sample). */
const SPLIT: PremiumClocksDoc = {
  ...DOC,
  as_of: "2026-12-21",
  forms: [
    form({
      form: "I-129", receipts: 9953, watched: 4071,
      periods: [{ days: 15, watched: 158, acted: 154, low: 93.7, high: 99, open_past: 0, approved: 127, denied: 0, evidence: 27,
        missed: { n: 4, refunded: 0, decided: 0, evidence: 0, closed: 0, waiting: 4, median_days_past: null } }],
      checks: [{ days: 5, watched: 2970, acted: 1336 }, { days: 10, watched: 1446, acted: 1324 }],
      decided_in: { cases: 3861, decided: 2070, days: 6, low: 6, high: 6 },
    }),
    form({ form: "I-140", receipts: 22, decided_in: { cases: 0, decided: 0, days: null, low: null, high: null } }),
  ],
};

vi.mock("@/lib/db/uscisSample", () => ({ getSamplePremium: async () => DOC }));

const { PremiumSample } = await import("../PremiumSample");
const { PremiumSampleView } = await import("../PremiumSampleView");
const para = (re: RegExp) => screen.getByText((_, el) => el?.tagName === "P" && re.test(el.textContent ?? ""));

describe("PremiumSampleView, led by the three figures", () => {
  it("leads with how long, how often met, and how often missed, in that order", () => {
    const { container } = render(<PremiumSampleView doc={SPLIT} form="I-129" />);
    const text = container.textContent ?? "";
    const at = (s: string) => text.indexOf(s);
    expect(at("Usually decided in 6 business days")).toBeGreaterThan(-1);
    expect(at("Met the 15-business-day clock 97%")).toBeGreaterThan(at("Usually decided in"));
    expect(at("Missed the clock 2.5%")).toBeGreaterThan(at("Met the 15-business-day clock"));
    expect(at("Missed the clock")).toBeLessThan(at("DHS's own count"));
  });

  it("shows an approval apart from a request for evidence, each of every clock watched", () => {
    render(<PremiumSampleView doc={SPLIT} form="I-129" />);
    expect(para(/^154 of 158 clocks watched to the last day: approved 80%, asked for evidence on 17% \(a request for evidence isn't a decision\)\.$/)).toBeInTheDocument();
    expect(para(/^4 of 158: none showed the refund, none decided yet\.$/)).toBeInTheDocument();
  });

  it("puts DHS's refunds in the third place where the sample can't say how often USCIS missed", () => {
    const { container } = render(<PremiumSampleView doc={SPLIT} form="I-140" />);
    expect(container.textContent).toContain("Refunded for missing the clock 1.2%");
    expect(screen.queryByText((_, el) => el?.tagName === "P" && el.textContent === "Usually decided in")).toBeNull();
  });
});

describe("PremiumSample", () => {
  it("leads an I-129 page with its watched clocks, each share from 30 or more", async () => {
    render(await PremiumSample({ form: "I-129" }));
    expect(para(/approved, denied or asked for evidence on 41% within 5 business days and 84% within 10, on a clock of 15 business days\./)).toBeInTheDocument();
    expect(para(/1,153 premium I-129 fees a year/)).toBeInTheDocument();
  });

  it("gives an I-140 page the refunds standing now, dated, and DHS's own count", async () => {
    render(await PremiumSample({ form: "I-140" }));
    expect(para(/21 premium I-140s we check show .Premium Processing Fee Will Be Refunded. as their newest status, the refund dated by USCIS, half of them 18 months or more before December 14, 2026, 14 of them over a year/)).toBeInTheDocument();
    expect(para(/1,473 premium I-140 fees a year of 122,136 requests, DHS's own count/)).toBeInTheDocument();
  });

  it("draws nothing on a form USCIS doesn't sell premium for", async () => {
    expect(await PremiumSample({ form: "I-485" })).toBeNull();
  });
});
