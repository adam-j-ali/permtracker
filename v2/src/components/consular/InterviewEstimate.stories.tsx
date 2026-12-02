import type { Meta, StoryObj } from "@storybook/nextjs-vite";

import { InterviewEstimate } from "./InterviewEstimate";

const monthly = (pairs: [string, string | null][]) => pairs.map(([asOf, month]) => ({ asOf, month }));

/** A consulate's "When will my interview be scheduled?", from State's monthly scheduling readings. */
const meta = {
  title: "Consulate/InterviewEstimate",
  component: InterviewEstimate,
  parameters: { layout: "padded" },
  tags: ["autodocs"],
  args: {
    post: "Mumbai",
    readings: {
      employment: monthly([
        ["2025-11-06", "2025-04"],
        ["2026-05-06", "2025-10"],
        ["2026-11-06", "2026-04"],
      ]),
      family: monthly([
        ["2025-11-06", "2024-03"],
        ["2026-05-06", "2024-03"],
        ["2026-11-06", "2024-03"],
      ]),
      immediate: monthly([["2026-11-06", null]]),
    },
  },
} satisfies Meta<typeof InterviewEstimate>;

export default meta;
type Story = StoryObj<typeof meta>;

export const BeforeAMonthIsPutIn: Story = {};

export const DuringThePause: Story = {
  args: { pausedSince: "about August 25, 2026" },
};
