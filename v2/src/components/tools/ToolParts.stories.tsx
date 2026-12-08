import type { Meta, StoryObj } from "@storybook/nextjs-vite";

import { CitingCases } from "./CitingCases";
import { RuleNotes } from "./RuleNotes";
import { SelectedInFull } from "./SelectedInFull";

/** The parts the tools and case pages print under a result: the rules behind it, the filings that cite a wage
 *  request, and a picked value named in full. */
const meta = {
  title: "Tools/ToolParts",
  component: RuleNotes,
  parameters: { layout: "padded" },
  tags: ["autodocs"],
  args: { items: [] },
} satisfies Meta<typeof RuleNotes>;

export default meta;
type Story = StoryObj<typeof meta>;

export const TheRules: Story = {
  args: {
    items: [
      "The ETA 9089 is filed within 180 days of the first recruitment step.",
      "It's filed at least 30 days after the last recruitment step.",
      "Recruitment begins, or the ETA 9089 is filed, while the wage determination is valid.",
    ],
  },
};

export const FilingsThatCite: Story = {
  render: () => (
    <CitingCases
      citing={[
        { caseNumber: "I-200-26100-000001", kind: "lca", program: "H-1B", employerName: "An Employer LLC", status: "certified", day: "2026-04-10" },
        { caseNumber: "H-300-26100-000002", kind: "seasonal", program: "H-2A", employerName: "A Farm Co", status: null, day: "2026-04-12" },
      ]}
    />
  ),
};

export const PickedInFull: Story = {
  render: () => <SelectedInFull label="Software Developers (15-1252)" />,
};
