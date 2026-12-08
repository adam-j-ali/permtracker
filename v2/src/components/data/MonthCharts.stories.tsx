import type { Meta, StoryObj } from "@storybook/nextjs-vite";

import { BulletinMonthStrip } from "./BulletinMonthStrip";
import { FilingMonthBars, type MonthCount } from "./FilingMonthBars";
import { MonthlyDecisionBars } from "./MonthlyDecisionBars";
import { AsPrinted, SevpEmployerTable } from "./SevpEmployerTable";
import { SevpRowsTable } from "./SevpRowsTable";
import type { MonthlyPoint } from "@/lib/uscisMonthly";

/** The month charts and ranked tables the data pages draw: the bulletin archive by year, filings by month decided
 *  and waiting, a report's monthly decisions, and a ranked list a page at a time. Every number is sample data. */
const meta = {
  title: "Data/MonthCharts",
  component: FilingMonthBars,
  parameters: { layout: "padded" },
  tags: ["autodocs"],
  args: { months: [], nouns: "", label: "" },
} satisfies Meta<typeof FilingMonthBars>;

export default meta;
type Story = StoryObj<typeof meta>;

const FILING_MONTHS: MonthCount[] = [
  { month: "2026-01", total: 900, pending: 120 },
  { month: "2026-02", total: 860, pending: 210 },
  { month: "2026-03", total: 940, pending: 390 },
  { month: "2026-04", total: 910, pending: 560 },
  { month: "2026-05", total: 980, pending: 770 },
  { month: "2026-06", total: 950, pending: 900 },
];

export const FilingMonths: Story = {
  args: { months: FILING_MONTHS, nouns: "wage requests", label: "Sample wage requests by filing month, decided and waiting" },
};

const point = (month: string, approved: number, denied: number): MonthlyPoint => ({
  month,
  received: null,
  approved,
  denied,
  pending: null,
  pending_6mo: null,
  avg_months: null,
});

export const MonthlyDecisions: Story = {
  render: () => (
    <MonthlyDecisionBars
      nouns="sample forms"
      label="Sample decisions by month, approved and denied"
      months={[
        { month: "2026-01", point: point("2026-01", 5200, 400) },
        { month: "2026-02", point: point("2026-02", 4800, 350) },
        { month: "2026-03", point: null },
        { month: "2026-04", point: point("2026-04", 5600, 420) },
        { month: "2026-05", point: point("2026-05", 6100, 380) },
      ]}
    />
  ),
};

export const BulletinArchive: Story = {
  render: () => (
    <BulletinMonthStrip
      newest="2026-12"
      months={["2025-10", "2025-11", "2025-12", "2026-01", "2026-02", "2026-04", "2026-05", "2026-06", "2026-07", "2026-08", "2026-09", "2026-10", "2026-11", "2026-12"]}
    />
  ),
};

const RANKED = [
  { rank: 1, employer: "A University", total: 4200, opt: 3100, stemOpt: 1100 },
  { rank: 2, employer: "An Employer LLC", total: 2900, opt: 1800, stemOpt: 1100 },
  { rank: 3, employer: "A Hospital", total: 1500, opt: 1200, stemOpt: 300 },
  { rank: 4, employer: "A Small Firm", total: 640, opt: null, stemOpt: null },
];

export const RankedList: Story = {
  render: () => (
    <div>
      <SevpEmployerTable
        list={{ year: 2026, list: "opt", rows: RANKED.map((r) => ({ ...r, cpt: null })), asPrinted: [] }}
      />{" "}
      <AsPrinted notes={["rank 3 printed above rank 2"]} />
    </div>
  ),
};

export const RankedListOneCount: Story = {
  render: () => (
    <SevpRowsTable
      opt={false}
      label="Sample employers by students, one count"
      rows={RANKED.map(({ rank, employer, total }) => ({ rank, employer, total, opt: null, stemOpt: null }))}
    />
  ),
};
