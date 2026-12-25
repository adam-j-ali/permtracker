import type { Meta, StoryObj } from "@storybook/nextjs-vite";

import { parseSeasonalTiming, timingView, type SeasonalTiming } from "@/lib/seasonalTiming";
import { DecidedTimeline } from "./DecidedTimeline";
import { SameDayCases } from "./SameDayCases";
import { SeasonalTimingPanel } from "./SeasonalTimingPanel";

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
          { caseNumber: "G-100-26030-700001", status: "WITHDRAWN", employerName: null, filedOn: "2026-01-30", group: "withdrawn", isThis: false },
          { caseNumber: "G-100-26030-700002", status: "DENIED", employerName: null, filedOn: "2026-01-30", group: "denied", isThis: false },
          { caseNumber: "G-100-26030-700003", status: "CERTIFIED", employerName: null, filedOn: "2026-01-30", group: "certified", isThis: true },
        ],
      }}
    />
  ),
};

// Sample figures in the timing table's own shape, parsed by the site's own reader.
const TIMING = parseSeasonalTiming(
  JSON.stringify({
    asOf: "2026-10-03T21:09:04Z",
    "H-2A": {
      daysToDecision: { n: 40000, p10: 11, p25: 17, p50: 26, p75: 35, p90: 44 },
      leadDays: { n: 40000, p10: 13, p25: 25, p50: 33, p75: 42, p90: 52 },
      decidedFrom: "2024-10-01",
      decidedTo: "2026-06-30",
      files: 2,
      onTime: { n: 40000, share: 0.65, deadlineDays: 30 },
    },
  }),
) as SeasonalTiming;

export const SeasonalCaseTiming: Story = {
  render: () => {
    const view = timingView({ caseNumber: "H-300-26276-000001", filingDate: "2026-10-03", firstDay: "2026-12-01", today: "2026-10-03", timing: TIMING });
    return <>{view ? <SeasonalTimingPanel view={view} firstDay="2026-12-01" filingDate="2026-10-03" /> : null}</>;
  },
};
