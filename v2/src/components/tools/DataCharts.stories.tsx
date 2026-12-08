import type { Meta, StoryObj } from "@storybook/nextjs-vite";

import { exampleCard } from "@/lib/timelinePicture";
import { FrontierProgressChart } from "./FrontierProgressChart";
import { I140Trends } from "./I140Trends";
import { QueueHistoryChart } from "./QueueHistoryChart";
import { QueueMonthChart } from "./QueueMonthChart";
import { StateConcentration, StateLeaders } from "./StateProfiles";
import { TimelinePictures } from "./TimelinePictures";
import { USStateMap } from "./USStateMap";

/** The data pages' charts: cases by state on a map, how far decisions have reached by filing month, each filing
 *  month's queue, and I-140 receipts and decisions by quarter. Sample figures only. */
const month = (filingMonth: string, total: number, decided: number) => ({
  filingMonth,
  total,
  pending: total - decided,
  decided,
  decidedPct: total > 0 ? (decided / total) * 100 : null,
});

const trend = (fiscalYear: number, quarter: number, category: string, categoryLabel: string, received: number) => ({
  fiscalYear,
  quarter,
  category,
  categoryLabel,
  received,
  approved: Math.round(received * 0.7),
  denied: Math.round(received * 0.1),
  pending: received * 3,
});

const meta = {
  title: "Tools/DataCharts",
  component: USStateMap,
  parameters: { layout: "padded" },
  tags: ["autodocs"],
  args: {
    states: [
      { state: "CA", total: 1000, certified: 900, denied: 50, withdrawn: 50, medianDays: 400, medianAnnualWage: 150000 },
      { state: "TX", total: 500, certified: 450, denied: 25, withdrawn: 25, medianDays: 380, medianAnnualWage: 120000 },
      { state: "NY", total: 250, certified: 200, denied: 25, withdrawn: 25, medianDays: 410, medianAnnualWage: 140000 },
    ],
  },
} satisfies Meta<typeof USStateMap>;

export default meta;
type Story = StoryObj<typeof meta>;

export const ByState: Story = {};

export const HowFarDecisionsReach: Story = {
  render: () => (
    <FrontierProgressChart
      filingMonth="2025-08"
      history={[
        { decisionMonth: "2026-01", medianFilingMonth: "2024-08", decisions: 12000 },
        { decisionMonth: "2026-02", medianFilingMonth: "2024-09", decisions: 13000 },
        { decisionMonth: "2026-03", medianFilingMonth: "2024-11", decisions: 14000 },
        { decisionMonth: "2026-04", medianFilingMonth: "2024-12", decisions: 15000 },
      ]}
    />
  ),
};

export const EachFilingMonth: Story = {
  render: () => (
    <QueueMonthChart
      months={[
        month("2025-06", 14000, 14000),
        month("2025-07", 13500, 13400),
        month("2025-08", 14200, 9000),
        month("2025-09", 13800, 4000),
        month("2025-10", 14100, 0),
      ]}
    />
  ),
};

export const I140ByQuarter: Story = {
  render: () => (
    <I140Trends
      rows={[
        trend(2025, 1, "EB2", "Second Preference", 28000),
        trend(2025, 2, "EB2", "Second Preference", 29000),
        trend(2025, 1, "E21", "Professionals with Advanced Degrees", 12000),
        trend(2025, 2, "E21", "Professionals with Advanced Degrees", 12500),
        trend(2025, 1, "NIW", "National Interest Waiver", 16000),
        trend(2025, 2, "NIW", "National Interest Waiver", 16500),
      ]}
    />
  ),
};

const profile = (state: string, total: number, topShare: number) => ({
  state,
  total,
  decided: Math.round(total * 0.95),
  denied: Math.round(total * 0.03),
  withdrawn: Math.round(total * 0.05),
  denialRate: 3.2,
  topOccupations: [{ key: "15-1252", label: "Software Developers", count: Math.round(total * topShare) }],
  topEmployers: [{ key: "an-employer-llc", label: "An Employer LLC", count: Math.round(total * topShare * 0.4) }],
  topOccupationShare: topShare * 100,
  topEmployerShare: topShare * 40,
});

const PROFILES = [profile("CA", 9000, 0.4), profile("TX", 5000, 0.3), profile("WA", 3000, 0.5), profile("NE", 600, 0.6)];

export const WhereOneJobLeads: Story = { render: () => <StateConcentration states={PROFILES} /> };

export const StateLeadersTable: Story = { render: () => <StateLeaders states={PROFILES} /> };

export const QueueMonthOverTime: Story = {
  render: () => (
    <QueueHistoryChart
      points={[
        { asOf: "2026-07-01", frontierMonth: "2024-11" },
        { asOf: "2026-08-01", frontierMonth: "2024-12" },
        { asOf: "2026-09-01", frontierMonth: "2025-02" },
        { asOf: "2026-10-01", frontierMonth: "2025-03" },
      ]}
    />
  ),
};

export const TimelinePicture: Story = { render: () => <TimelinePictures cards={[exampleCard()]} /> };
