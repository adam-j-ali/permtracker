import type { Meta, StoryObj } from "@storybook/nextjs-vite";

import { CutoffLine, DecidedBar, WaitBar } from "./BoardParts";

/** The boards' shared pictures: a step's wait as a bar on one scale, a bulletin cutoff, and a day's decisions. */
const meta = {
  title: "Board/WaitBar",
  component: WaitBar,
  parameters: { layout: "padded" },
  tags: ["autodocs"],
} satisfies Meta<typeof WaitBar>;

export default meta;
type Story = StoryObj<typeof meta>;

export const ShortWait: Story = {
  args: {
    days: 91,
    scaleDays: 548,
    from: "Jul 21 filed",
    to: "Oct 20 decided",
    words: "3 months",
    label: "From July 21, filed, to October 20, decided",
  },
};

export const LongWait: Story = {
  args: {
    days: 548,
    scaleDays: 548,
    from: "Jan 5 filed",
    to: "Jul 6 next year",
    words: "18 months",
    label: "From January 5, filed, to July 6 the next year",
  },
};

export const BulletinCutoff: StoryObj<typeof CutoffLine> = {
  render: () => (
    <CutoffLine cutoff="2013-01-01" bulletinMonth="2026-12" label="The EB-2 India cutoff, January 1, 2013" note="Final action dates, December 2026" />
  ),
};

export const DayOfDecisions: StoryObj<typeof DecidedBar> = {
  render: () => (
    <DecidedBar
      dayLabel="Monday, November 30"
      parts={[
        { status: "certified", n: 431 },
        { status: "denied", n: 32 },
        { status: "withdrawn", n: 15 },
      ]}
    />
  ),
};
