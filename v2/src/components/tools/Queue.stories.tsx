import type { Meta, StoryObj } from "@storybook/nextjs-vite";

import { buildWall } from "@/lib/casePosition";
import { CaseWall } from "./CaseWall";

/** The wall of cases between where DOL is working and one filing month, built by the site's own wall builder from
 *  sample months. */
const month = (m: string, total: number, decidedPct: number) => {
  const decided = Math.round((total * decidedPct) / 100);
  return { month: m, total, pending: total - decided, decided, decidedPct };
};

const WALL = buildWall(
  [
    month("2025-01", 9000, 99),
    month("2025-02", 9200, 97),
    month("2025-03", 9500, 85),
    month("2025-04", 9800, 40),
    month("2025-05", 10100, 12),
    month("2025-06", 10300, 2),
  ],
  "2025-06",
);

const meta = {
  title: "Tools/Queue",
  component: CaseWall,
  parameters: { layout: "padded" },
  tags: ["autodocs"],
  args: { wall: WALL! },
} satisfies Meta<typeof CaseWall>;

export default meta;
type Story = StoryObj<typeof meta>;

export const CasesAhead: Story = {};

export const AttributedToTheMonth: Story = { args: { attribution: "month" } };
