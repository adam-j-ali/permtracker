import type { Meta, StoryObj } from "@storybook/nextjs-vite";

import { Figure, FigureRow } from "./FigureRow";

/** The figure cards every data page opens with, one per source kind: the agency's own, our count, people's reports. */
const meta = {
  title: "Data/FigureRow",
  component: FigureRow,
  parameters: { layout: "padded" },
  tags: ["autodocs"],
  args: { children: null },
} satisfies Meta<typeof FigureRow>;

export default meta;
type Story = StoryObj<typeof meta>;

export const ThreeKinds: Story = {
  render: () => (
    <FigureRow>
      <Figure kind="official" label="DOL's average wait" value="482 days" note="DOL's page, November 26, 2026" />
      <Figure kind="measured" label="Still waiting" value="79,961" note="Our check of DOL's case status, December 1, 2026" />
      <Figure kind="community" label="People's reported wait" value="16 months" note="From 2,104 cases people reported" />
    </FigureRow>
  ),
};
