import type { Meta, StoryObj } from "@storybook/nextjs-vite";

import { WorkDetailOutcomes } from "./WorkDetailOutcomes";

const meta = {
  title: "Community/WorkDetailOutcomes",
  component: WorkDetailOutcomes,
  parameters: { layout: "padded" },
  args: { floor: 10, groups: [] },
} satisfies Meta<typeof WorkDetailOutcomes>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Groups past the floor: each one's approved share, its count and its 95% range. */
export const PastTheFloor: Story = {
  args: {
    groups: [
      { detail: "workField", value: "computing", decided: 24, approved: 21, share: 21 / 24, low: 69.0, high: 95.7 },
      { detail: "workField", value: "life-sciences", decided: 12, approved: 11, share: 11 / 12, low: 64.6, high: 98.5 },
      { detail: "workSector", value: "research", decided: 30, approved: 26, share: 26 / 30, low: 70.3, high: 94.7 },
      { detail: "workSector", value: "industry", decided: 14, approved: 10, share: 10 / 14, low: 45.4, high: 88.3 },
      { detail: "filedBy", value: "lawyer", decided: 28, approved: 25, share: 25 / 28, low: 72.8, high: 96.3 },
      { detail: "filedBy", value: "self", decided: 11, approved: 7, share: 7 / 11, low: 35.4, high: 84.8 },
    ],
  },
};

/** No group past the floor yet: the one line inviting people to add their details. */
export const BeforeTheFloor: Story = {};
