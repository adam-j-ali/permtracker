import type { Meta, StoryObj } from "@storybook/nextjs-vite";

import { CONSULATE_PAUSED, I140_REGULAR, I485_FIELD_OFFICE, PERM_WAITING, SAMPLE_ONLY } from "./samples";
import { YourGreenCard } from "./YourGreenCard";

/**
 * "Your green card", the home for a person waiting on their own case, drawn for four made-up people at four steps.
 * Every number here is impossible on purpose (all zeros), and every figure is a sample: never a reader's case or an
 * agency's own count.
 */

const meta = {
  title: "App/YourGreenCard",
  component: YourGreenCard,
  parameters: { layout: "padded" },
  tags: ["autodocs"],
  args: { data: PERM_WAITING },
} satisfies Meta<typeof YourGreenCard>;

export default meta;
type Story = StoryObj<typeof meta>;

export const WaitingAtDol: Story = { args: { data: PERM_WAITING } };
export const RegularI140: Story = { args: { data: I140_REGULAR } };
export const I485AtFieldOffice: Story = { args: { data: I485_FIELD_OFFICE } };
export const ConsulatePaused: Story = { args: { data: CONSULATE_PAUSED } };
/** A new account holding only the sample case: the sample's road, marked as one, and the ways to make it theirs. */
export const SampleOnly: Story = { args: { data: SAMPLE_ONLY } };
/** Under the journey map: each part said once, the month's share in "People like you" alone. */
export const UnderTheMap: Story = { args: { data: PERM_WAITING, mapAbove: true } };
/** People like you from reported timelines: the person's days among everyone's middle half and median. */
export const PeopleReported: Story = {
  args: {
    data: {
      ...I485_FIELD_OFFICE,
      peers: {
        line: "Yours is at day 210. Of 412 people's reported I-485s at Newark, counted from filing, half were decided by day 180 and three in four by day 260.",
        share: null,
        standing: "waiting",
        spread: { p25: 120, median: 180, p75: 260, days: 210 },
        rows: [{ kind: "community", text: "Decided in the last 6 months." }],
        source: "People's reports",
        href: "/green-card-timelines",
      },
    },
  },
};

/** The same people as bars: how many took each span of days, the person's own bar in lime. */
export const PeopleReportedBars: Story = {
  args: {
    data: {
      ...PeopleReported.args!.data!,
      peers: {
        ...PeopleReported.args!.data!.peers!,
        spread: {
          p25: 120,
          median: 180,
          p75: 260,
          days: 210,
          bins: { width: 30, top: 360, counts: [4, 12, 25, 40, 55, 62, 58, 45, 35, 25, 18, 13, 20] },
        },
      },
    },
  },
};
