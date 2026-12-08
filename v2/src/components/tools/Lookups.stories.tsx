import type { Meta, StoryObj } from "@storybook/nextjs-vite";

import { CaseNotFound } from "./CaseNotFound";
import { EXAMPLE_ONLINE_RECEIPT } from "@/lib/uscis/exampleReceipts";
import { DolUnanswered } from "./DolUnanswered";
import { LineAhead } from "./LineAhead";
import { SavedReceipts } from "./SavedReceipts";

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

export const NotFoundYet: Story = {
  render: () => (
    <CaseNotFound
      caseNumber="G-100-26044-999999"
      parsed={{ caseNumber: "G-100-26044-999999", prefix: "G-100", filingDate: "2026-02-13", filingMonth: "2026-02", serial: "999999" }}
      cohort={{ month: "2026-02", total: 1000, pending: 250, decided: 750, decidedPct: 75 }}
      wall={null}
      neighbours={[]}
      publishedFront={null}
      publishedAsOf={null}
      mirrorSize={400000}
      dolMiss="none"
    />
  ),
};

// The site's own example receipt, never a real case; the list lives in this browser's storage only.
export const ReceiptsKeptHere: Story = { render: () => <SavedReceipts current={EXAMPLE_ONLINE_RECEIPT} /> };
