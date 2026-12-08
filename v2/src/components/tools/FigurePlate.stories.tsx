import type { Meta, StoryObj } from "@storybook/nextjs-vite";

import { BarRows } from "@/components/data/BarRows";
import { FigurePlate } from "./FigurePlate";

/** The frame a chart sits in on a page: its title, what it covers, a caption and its source. */
const meta = {
  title: "Tools/FigurePlate",
  component: FigurePlate,
  parameters: { layout: "padded" },
  tags: ["autodocs"],
} satisfies Meta<typeof FigurePlate>;

export default meta;
type Story = StoryObj<typeof meta>;

export const WithBars: Story = {
  args: {
    title: "Decisions each fiscal year",
    subject: "PERM, October to September",
    caption: "Every PERM decision DOL recorded, by the fiscal year it was decided in.",
    source: "DOL's PERM disclosure files",
    children: (
      <BarRows
        label="PERM decisions each fiscal year"
        rows={[
          { key: "2024", label: "FY2024", value: 114450, text: "114,450", tone: "green" },
          { key: "2025", label: "FY2025", value: 146936, text: "146,936", tone: "green" },
        ]}
      />
    ),
  },
};
