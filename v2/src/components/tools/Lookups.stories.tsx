import type { Meta, StoryObj } from "@storybook/nextjs-vite";

import { DolUnanswered } from "./DolUnanswered";
import { LineAhead } from "./LineAhead";

/** A lookup's harder answers: DOL's service didn't answer for a number, and how many cases sit ahead of a filing month. */
const meta = {
  title: "Tools/Lookups",
  component: DolUnanswered,
  parameters: { layout: "padded" },
  tags: ["autodocs"],
  args: { caseNumber: "P-100-26030-700001", label: "Prevailing wage request", miss: "records" },
} satisfies Meta<typeof DolUnanswered>;

export default meta;
type Story = StoryObj<typeof meta>;

export const NoAnswerYet: Story = {};

export const NoAnswerWithAlerts: Story = { args: { watch: "pwd" } };

export const CasesAhead: Story = {
  render: () => (
    <LineAhead
      perDay={null}
      rows={[
        { key: "before:2026-01", label: "Before Jan 2026", n: 1200, own: false },
        { key: "2026-01", label: "Jan 2026", n: 900, own: false },
        { key: "2026-02", label: "Feb 2026", n: 650, own: true },
      ]}
    />
  ),
};
