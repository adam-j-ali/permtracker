import type { Meta, StoryObj } from "@storybook/nextjs-vite";

import { CaseEstimate } from "./CaseEstimate";

/** A case's estimate: when its decision may come, from the stage it's in and how earlier filing months went.
 *  A made-up case with sample figures, never a reader's case or DOL's own numbers. */
const ESTIMATOR = {
  frontier: { analystQueueMonth: "2025-09", officialAvgDays: null, asOf: "2026-11-30", from: "check" as const },
  cohorts: [
    { cohortMonth: "2024-06", decided: 8_200, totalReceived: 8_400, p25: 410, p50: 455, p75: 505, p90: 540 },
    { cohortMonth: "2024-07", decided: 8_000, totalReceived: 8_300, p25: 405, p50: 450, p75: 500, p90: 535 },
  ],
  frontierAdvance: { rate: 1.2, fromMonth: "2025-03", toMonth: "2025-09", pointsUsed: 6, slowest: 0.8, fastest: 1.6 },
};

const meta = {
  title: "Tools/CaseEstimate",
  component: CaseEstimate,
  parameters: { layout: "padded" },
  tags: ["autodocs"],
  args: {
    filingDate: "2026-05-05",
    status: "ANALYST REVIEW",
    isFinal: false,
    estimator: ESTIMATOR,
    today: "2026-12-08",
  },
} satisfies Meta<typeof CaseEstimate>;

export default meta;
type Story = StoryObj<typeof meta>;

export const InAnalystReview: Story = {};

/** A case filed long before the months now being decided: its own wait, never called an average. */
export const PastTheUsualWait: Story = {
  args: { filingDate: "2025-01-15", status: null },
};
