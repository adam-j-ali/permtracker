import type { Meta, StoryObj } from "@storybook/nextjs-vite";

import { DateRuler } from "./DateRuler";
import { AnswerPanel, BaselineMultiple, FreshnessDots, Verdict } from "./Insight";

/** How a tool gives its answer: the verdict, the panel it sits in, a rate against its baseline, how fresh each source
 *  is, and a date range drawn as a ruler with its deadlines marked. */
const meta = {
  title: "Tools/Answers",
  component: AnswerPanel,
  parameters: { layout: "padded" },
  tags: ["autodocs"],
  args: { children: null },
} satisfies Meta<typeof AnswerPanel>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Panel: Story = {
  args: {
    verdict: "Inside the window",
    direction: "good",
    label: "Your filing window",
    children: <p className="text-base">The ETA 9089 can be filed from these dates, worked out from the ones you typed.</p>,
    source: "From 20 CFR 656.17(e)",
  },
};

export const Verdicts: Story = {
  render: () => (
    <div className="flex flex-wrap gap-3">
      <Verdict direction="good">On time</Verdict> <Verdict direction="warn">Close to the deadline</Verdict>{" "}
      <Verdict direction="bad">Past the deadline</Verdict> <Verdict direction="flat">No dates yet</Verdict>
    </div>
  ),
};

export const AgainstTheBaseline: Story = { render: () => <BaselineMultiple rate={0.12} baseline={0.04} withTitle /> };

export const HowFresh: Story = {
  render: () => (
    <FreshnessDots
      items={[
        { label: "Sample case status", asOf: "today", kind: "live" },
        { label: "Quarterly disclosure file", asOf: "FY2026 Q4", kind: "window" },
      ]}
    />
  ),
};

export const Ruler: Story = {
  render: () => (
    <DateRuler
      from="2026-03-01"
      to="2026-08-28"
      fromLabel="First recruitment step"
      toLabel="Last day to file"
      today="2026-05-15"
      marks={[{ at: "2026-04-15", label: "Recruitment ends", tone: "ink" }]}
      emptyHint="Type your first recruitment date to see the window."
    />
  ),
};
