import type { Meta, StoryObj } from "@storybook/nextjs-vite";

import { DecidedTimeline } from "./DecidedTimeline";
import { SameDayCases } from "./SameDayCases";

/** A decided case's record drawn as a timeline, and the cases DOL received the same day with how each ended. */
const meta = {
  title: "Tools/CaseRecords",
  component: DecidedTimeline,
  parameters: { layout: "padded" },
  tags: ["autodocs"],
  args: { read: null },
} satisfies Meta<typeof DecidedTimeline>;

export default meta;
type Story = StoryObj<typeof meta>;

export const DecidedCase: Story = {
  args: {
    read: {
      record: {
        receivedDate: "2025-08-20",
        decisionDate: "2026-06-10",
        status: "Certified",
        jobOrderStart: "2025-05-01",
        jobOrderEnd: "2025-06-02",
        paper1: "A city newspaper",
        ad1: "2025-05-04",
        paper2: "A city newspaper",
        ad2: "2025-05-11",
        recrSteps: null,
        pwd: { number: "P-100-25001-000001", filed: "2024-11-01", determined: "2025-03-14", level: "II", wage: 98000, unit: "Year", expires: null },
      },
      employer: { employees: 120, since: 2019 },
    },
  },
};

export const ReceivedTheSameDay: Story = {
  render: () => (
    <SameDayCases
      data={{
        day: "2026-01-30",
        total: 10,
        counts: { certified: 6, denied: 1, withdrawn: 1, aside: 1, inLine: 1 },
        nearby: [
          { caseNumber: "G-100-26030-700001", status: "WITHDRAWN", employerName: null, group: "withdrawn", isThis: false },
          { caseNumber: "G-100-26030-700002", status: "DENIED", employerName: null, group: "denied", isThis: false },
          { caseNumber: "G-100-26030-700003", status: "CERTIFIED", employerName: null, group: "certified", isThis: true },
        ],
      }}
    />
  ),
};
