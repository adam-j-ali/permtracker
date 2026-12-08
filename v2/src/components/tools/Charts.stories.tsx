import type { Meta, StoryObj } from "@storybook/nextjs-vite";

import { DailyDecisionsChart } from "./DailyDecisionsChart";
import { RateBars } from "./RateBars";

/** Two of the tools' charts: decisions each day, drawn by week, and rates against a baseline with their margins.
 *  Sample figures only. */
const DAYS = Array.from({ length: 42 }, (_, i) => {
  const d = new Date(Date.UTC(2026, 10, 2 + i));
  const weekend = d.getUTCDay() === 0 || d.getUTCDay() === 6;
  return { date: d.toISOString().slice(0, 10), total: weekend ? 0 : 400 + ((i * 37) % 160) };
});

const meta = {
  title: "Tools/Charts",
  component: DailyDecisionsChart,
  parameters: { layout: "padded" },
  tags: ["autodocs"],
  args: { points: DAYS },
} satisfies Meta<typeof DailyDecisionsChart>;

export default meta;
type Story = StoryObj<typeof meta>;

export const DecisionsEachDay: Story = {};

export const RatesAgainstBaseline: Story = {
  render: () => (
    <RateBars
      baseline={4}
      rows={[
        { label: "Level I wage", rate: 6.2, decided: 800, denied: 50 },
        { label: "Level II wage", rate: 4.1, decided: 1200, denied: 49 },
        { label: "Level IV wage", rate: 2.3, decided: 600, denied: 14 },
      ]}
    />
  ),
};
