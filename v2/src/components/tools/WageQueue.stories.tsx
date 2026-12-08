import type { Meta, StoryObj } from "@storybook/nextjs-vite";

import { PwdBacklogChart } from "./PwdBacklogChart";
import { PwdQueueEstimator } from "./PwdQueueEstimator";

/** The wage request queue: how many requests are left from each receipt month, and the estimator that reads it to
 *  date a request. Sample figures only. */
const BACKLOG = [
  { receiptMonth: "2026-06", remainingRequests: 900 },
  { receiptMonth: "2026-07", remainingRequests: 6200 },
  { receiptMonth: "2026-08", remainingRequests: 11800 },
  { receiptMonth: "2026-09", remainingRequests: 12400 },
  { receiptMonth: "2026-10", remainingRequests: 12900 },
];

const meta = {
  title: "Tools/WageQueue",
  component: PwdBacklogChart,
  parameters: { layout: "padded" },
  tags: ["autodocs"],
  args: { backlog: BACKLOG },
} satisfies Meta<typeof PwdBacklogChart>;

export default meta;
type Story = StoryObj<typeof meta>;

export const RequestsLeftByMonth: Story = {};

export const OneMonthPicked: Story = { args: { selectedMonth: "2026-08" } };

export const DateARequest: Story = {
  render: () => (
    <PwdQueueEstimator
      frontier={{ oewsMonth: "2026-06", nonOewsMonth: "2026-05" }}
      backlog={BACKLOG}
      asOf="2026-11-30"
      clearancePerMonth={10000}
      today="2026-12-08"
    />
  ),
};
