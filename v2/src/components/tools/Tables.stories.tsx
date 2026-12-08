import { useState } from "react";
import type { Meta, StoryObj } from "@storybook/nextjs-vite";

import { nextSort, sortRows, type SortColumn, type SortState } from "@/lib/tableSort";
import { SortableHeader } from "./SortableHeader";
import { WageProposalTable } from "./WageProposalTable";

interface Row {
  employer: string;
  filed: string;
  wage: number;
}

const ROWS: Row[] = [
  { employer: "An Employer LLC", filed: "2026-03-30", wage: 120000 },
  { employer: "A Second Co", filed: "2026-02-11", wage: 98000 },
  { employer: "A Third Inc", filed: "2026-04-02", wage: 143000 },
];

const COLUMNS: SortColumn<Row>[] = [
  { key: "employer", label: "Employer", get: (r) => r.employer },
  { key: "filed", label: "Filed", get: (r) => r.filed, descFirst: true },
  { key: "wage", label: "Yearly wage", get: (r) => r.wage, descFirst: true },
];

function SortedTable() {
  const [sort, setSort] = useState<SortState>({ key: "filed", dir: "desc" });
  return (
    <table className="w-full border-collapse text-left text-base">
      <caption className="sr-only">Sample cases, sortable by each column</caption>
      <SortableHeader columns={COLUMNS} sort={sort} onSort={(k) => setSort((cur) => nextSort(cur, k, COLUMNS))} />
      <tbody>
        {sortRows(ROWS, COLUMNS, sort).map((r) => (
          <tr key={r.employer} className="border-t-2 border-border">
            <td className="px-3 py-2">{r.employer} </td>
            <td className="px-3 py-2">{r.filed} </td>
            <td className="px-3 py-2">{r.wage.toLocaleString("en-US")} </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/** A table whose columns sort: click a heading to order by it, again to turn it round. Sample rows only. */
const meta = {
  title: "Tools/Tables",
  component: SortedTable,
  parameters: { layout: "padded" },
  tags: ["autodocs"],
} satisfies Meta<typeof SortedTable>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Sortable: Story = {};

export const WageLevelsUnderTheProposal: Story = {
  render: () => (
    <WageProposalTable
      stage={{ sentToReview: null, finalPublished: null }}
      levels={[
        { level: "I", hourly: 45.1, yearly: 93808 },
        { level: "II", hourly: 54.2, yearly: 112736 },
        { level: "III", hourly: 63.3, yearly: 131664 },
        { level: "IV", hourly: 72.4, yearly: 150592 },
      ]}
    />
  ),
};
