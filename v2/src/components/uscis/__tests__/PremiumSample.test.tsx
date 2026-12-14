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

vi.mock("@/lib/db/uscisSample", () => ({ getSamplePremium: async () => DOC }));

const { PremiumSample } = await import("../PremiumSample");
const para = (re: RegExp) => screen.getByText((_, el) => el?.tagName === "P" && re.test(el.textContent ?? ""));

describe("PremiumSample", () => {
  it("leads an I-129 page with its watched clocks, each share from 30 or more", async () => {
    render(await PremiumSample({ form: "I-129" }));
    expect(para(/approved, denied or asked for evidence on 41% within 5 business days and 84% within 10, on a clock of 15 business days\./)).toBeInTheDocument();
    expect(para(/1,153 premium I-129 fees a year/)).toBeInTheDocument();
  });

  it("gives an I-140 page the refunds standing now, dated, and DHS's own count", async () => {
    render(await PremiumSample({ form: "I-140" }));
    expect(para(/21 premium I-140s in our sample show .Premium Processing Fee Will Be Refunded. as their newest status, the refund dated by USCIS a median of 18 months before December 14, 2026, 14 of them over a year/)).toBeInTheDocument();
    expect(para(/1,473 premium I-140 fees a year for missing the clock, 1.2% of 122,136 requests/)).toBeInTheDocument();
  });

  it("draws nothing on a form USCIS doesn't sell premium for", async () => {
    expect(await PremiumSample({ form: "I-485" })).toBeNull();
  });
});
