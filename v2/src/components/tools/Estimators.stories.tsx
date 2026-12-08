import type { Meta, StoryObj } from "@storybook/nextjs-vite";

import { I140QueueEstimator } from "./I140QueueEstimator";
import { PermTimelineEstimator } from "./PermTimelineEstimator";

/** The two queue estimators: where a PERM filing month stands and when it might be decided, and how long an I-140
 *  category's queue would take to clear. Sample figures only, never DOL's or USCIS's. */
const COHORTS = ["2025-06", "2025-07", "2025-08", "2025-09", "2025-10", "2025-11", "2025-12"].map((cohortMonth, i) => ({
  cohortMonth,
  decided: Math.max(0, 12000 - i * 2200),
  totalReceived: 12500,
  p25: 380,
  p50: 420,
  p75: 470,
  p90: 520,
}));

const meta = {
  title: "Tools/Estimators",
  component: PermTimelineEstimator,
  parameters: { layout: "padded" },
  tags: ["autodocs"],
  args: {
    frontier: { analystQueueMonth: "2025-08", officialAvgDays: null, asOf: "2026-11-30", from: "check" },
    cohorts: COHORTS,
    initialMonth: "2025-11",
    frontierAdvance: { rate: 1, fromMonth: "2025-03", toMonth: "2025-08", pointsUsed: 6, slowest: 0.6, fastest: 1.4 },
    disclosure: null,
    today: "2026-12-08",
  },
} satisfies Meta<typeof PermTimelineEstimator>;

export default meta;
type Story = StoryObj<typeof meta>;

export const PermFilingMonth: Story = {};

export const I140Queue: Story = {
  render: () => (
    <I140QueueEstimator
      asOfQuarter="FY2026 Q3"
      sourceFile={null}
      subtypes={[
        { code: "E21", label: "Advanced degree or exceptional ability", pending: 40000, received: 15000, approved: 14000, denied: 900 },
        { code: "E31", label: "Skilled worker or professional", pending: 30000, received: 12000, approved: 11000, denied: 700 },
      ]}
    />
  ),
};
