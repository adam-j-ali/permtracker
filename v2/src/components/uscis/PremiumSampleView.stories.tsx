import type { Meta, StoryObj } from "@storybook/nextjs-vite";

import type { PremiumClocksDoc, PremiumFormFigures, PremiumPeriod } from "@/lib/premiumSample";
import { PremiumSampleView } from "./PremiumSampleView";

/**
 * A premium form's section, with made-up figures: the three lead figures where the sample supports them (how long a
 * premium case usually takes, the clock met with approvals apart from requests for evidence, the clock missed), and
 * DHS's own refund count in the third place where it doesn't.
 */
const period = (p: Partial<PremiumPeriod>): PremiumPeriod => ({ days: 15, watched: 0, acted: 0, low: null, high: null, open_past: 0, ...p });
const figures = (f: Partial<PremiumFormFigures> & { form: PremiumFormFigures["form"] }): PremiumFormFigures => ({
  receipts: 0, clocks: 0, watched: 0, acted: 0, stopped_for_evidence: 0, refunded: 0, set_apart: 0, open: 0,
  ever_stopped: 0, ever_restarted: 0, periods: [period({})], checks: [{ days: 5, watched: 0, acted: 0 }, { days: 10, watched: 0, acted: 0 }],
  refunds_now: { n: 0, oldest: null, median_days: null, over_a_year: 0 }, ...f,
});

const DOC: PremiumClocksDoc = {
  as_of: "2026-12-21",
  window_from: "2026-11-25",
  floor: 30,
  slack: 5,
  forms: [
    figures({
      form: "I-129", receipts: 9800, watched: 4000,
      periods: [period({ watched: 160, acted: 152, low: 90.5, high: 97.5, approved: 124, denied: 2, evidence: 26,
        missed: { n: 8, refunded: 3, decided: 5, evidence: 1, closed: 0, waiting: 2, median_days_past: 4 } })],
      checks: [{ days: 5, watched: 2900, acted: 1300 }, { days: 10, watched: 1400, acted: 1290 }],
      decided_in: { cases: 3800, decided: 2000, days: 6, low: 5, high: 7 },
    }),
    figures({
      form: "I-140", receipts: 22, refunds_now: { n: 21, oldest: "2023-05-16", median_days: 536, over_a_year: 14 },
      periods: [period({}), period({ days: 45 })],
      decided_in: { cases: 0, decided: 0, days: null, low: null, high: null },
    }),
    figures({
      form: "I-539", receipts: 240, watched: 6, periods: [period({ days: 30, watched: 3, acted: 2 })],
      decided_in: { cases: 6, decided: 1, days: null, low: null, high: null },
    }),
    figures({
      form: "I-765", receipts: 1080, watched: 210, periods: [period({ days: 30 })],
      checks: [{ days: 5, watched: 168, acted: 3 }, { days: 10, watched: 91, acted: 2 }],
      decided_in: { cases: 206, decided: 1, days: null, low: null, high: null },
    }),
  ],
};

const meta = {
  title: "USCIS/PremiumSampleView",
  component: PremiumSampleView,
  parameters: { layout: "padded" },
  args: { doc: DOC, form: "I-129" },
} satisfies Meta<typeof PremiumSampleView>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Every figure the sample can give: decided in, met with its split, missed with what came after. */
export const AllThree: Story = {};

/** A form with no clocks watched to its last day: DHS's refund count stands in the third place. */
export const DhsInThirdPlace: Story = { args: { form: "I-140" } };

/** A 30-day clock not yet reached: the days 5 and 10 lead, beside DHS's count. */
export const PeriodNotReached: Story = { args: { form: "I-765" } };
