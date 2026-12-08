import type { Meta, StoryObj } from "@storybook/nextjs-vite";

import { BarRows, StackedBar, type BarRow } from "./BarRows";

/** The bar rows every data page draws its lists with, and the stacked bar for a set of outcomes. */
const meta = {
  title: "Data/BarRows",
  component: BarRows,
  parameters: { layout: "padded" },
  tags: ["autodocs"],
} satisfies Meta<typeof BarRows>;

export default meta;
type Story = StoryObj<typeof meta>;

const ROWS: BarRow[] = [
  { key: "a", label: "Amazon", sub: "Seattle, Washington", value: 1840, text: "1,840", tone: "primary" },
  { key: "b", label: "Google", sub: "Mountain View, California", value: 1210, text: "1,210", tone: "blue" },
  { key: "c", label: "Microsoft", sub: "Redmond, Washington", value: 640, text: "640", tone: "green" },
  { key: "d", label: "A small employer", value: null, text: "", nullText: "No figure" },
];

export const Rows: Story = { args: { rows: ROWS, label: "PERM certifications by employer" } };

export const InlineRows: Story = { args: { rows: ROWS, inline: true, label: "PERM certifications by employer" } };

export const Outcomes: Story = {
  args: { rows: [] },
  render: () => (
    <StackedBar
      label="How 1,000 decisions ended"
      segments={[
        { key: "certified", label: "Certified", value: 912 },
        { key: "denied", label: "Denied", value: 61 },
        { key: "withdrawn", label: "Withdrawn", value: 27 },
      ]}
    />
  ),
};
