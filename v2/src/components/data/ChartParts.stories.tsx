import type { Meta, StoryObj } from "@storybook/nextjs-vite";

import { ChartHit, hitRow, hitSpan } from "./ChartHit";
import { ChartHitRows } from "./ChartHitRows";
import { ChartTips } from "./ChartTips";
import { DecidedShare, Spark, SplitBar } from "./FigureVisual";
import { RecordShares } from "./RecordShares";

/** The parts every hand-drawn chart shares: the tooltip wrapper, the hover columns, the small pictures inside a
 *  figure card, and one search's reach drawn as one bar. The numbers are sample data. */
const meta = {
  title: "Data/ChartParts",
  component: ChartTips,
  parameters: { layout: "padded" },
  tags: ["autodocs"],
  args: { label: "", children: null },
} satisfies Meta<typeof ChartTips>;

export default meta;
type Story = StoryObj<typeof meta>;

const W = 320;
const H = 120;
const MONTHS = [
  { name: "January", n: 42 },
  { name: "February", n: 58 },
  { name: "March", n: 35 },
  { name: "April", n: 71 },
  { name: "May", n: 64 },
];
const MAX = Math.max(...MONTHS.map((m) => m.n));
const BW = W / MONTHS.length;

export const BarsWithTips: Story = {
  render: () => (
    <ChartTips label="Sample filings by month">
      <svg viewBox={`0 0 ${W} ${H}`} width={W} height={H} role="img" aria-label="Sample filings by month, January to May">
        {MONTHS.map((m, i) => {
          const h = (m.n / MAX) * (H - 8);
          return (
            <ChartHit key={m.name} tip={`${m.name}\n${m.n} filed`} x={i * BW} width={BW} y={0} height={H}>
              <rect x={i * BW + 6} y={H - h} width={BW - 12} height={h} className="fill-data-info" />
            </ChartHit>
          );
        })}
      </svg>{" "}
      <p className="mt-2 text-sm text-soft">Sample filings, January to May.</p>
    </ChartTips>
  ),
};

const x = (i: number) => 10 + (i * (W - 20)) / (MONTHS.length - 1);
const y = (n: number) => H - 6 - (n / MAX) * (H - 12);

export const LineWithManyPoints: Story = {
  render: () => (
    <ChartTips label="Sample decisions by month">
      <svg viewBox={`0 0 ${W} ${H}`} width={W} height={H} role="img" aria-label="Sample decisions by month, drawn as a line">
        <path
          d={MONTHS.map((m, i) => `${i ? "L" : "M"}${x(i)} ${y(m.n)}`).join(" ")}
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
        />
        <ChartHitRows
          rows={MONTHS.map((m, i) => hitRow(hitSpan(i, MONTHS.length, x, 0, W), x(i), y(m.n), `${m.name}\n${m.n} decided`))}
          y={0}
          height={H}
        />
      </svg>{" "}
      <p className="mt-2 text-sm text-soft">Sample decisions, January to May.</p>
    </ChartTips>
  ),
};

export const FigurePictures: Story = {
  render: () => (
    <div className="grid max-w-sm gap-5 text-base">
      <div>
        <p className="font-semibold">A figure that moves</p>{" "}
        <Spark values={[12, 18, 15, 22, 27, 25, 31]} />
      </div>{" "}
      <div>
        <p className="font-semibold">A figure that is a share</p>{" "}
        <SplitBar
          parts={[
            { value: 88, tone: "good" },
            { value: 7, tone: "bad" },
            { value: 5, tone: "withdrawn" },
          ]}
          label="88 of 100 sample decisions certified, 7 denied and 5 withdrawn"
        />
      </div>{" "}
      <div>
        <p className="font-semibold">One month, decided and waiting</p>{" "}
        <DecidedShare monthName="March" decided={640} pending={360} />
      </div>
    </div>
  ),
};

export const OneSearchReach: Story = {
  render: () => (
    <RecordShares
      rows={[
        { key: "perm", label: "PERM", prefixes: ["G-100", "G-200", "G-300", "G-400"], n: 4200, href: "#perm", swatch: "bg-data-good" },
        { key: "pwd", label: "Wage requests", prefixes: ["P-100"], n: 3100, href: "#pwd", swatch: "bg-data-info" },
        { key: "lca", label: "H-1B labor condition applications", prefixes: ["I-200", "I-201", "I-202", "I-203"], n: 9800, href: "#lca", swatch: "bg-data-warn" },
        {
          key: "seasonal",
          label: "H-2A, H-2B and CW-1",
          prefixes: ["H-300", "H-400", "C-500", "P-400", "P-500", "JO-A-300"],
          n: null,
          href: "#seasonal",
          swatch: "bg-chart-purple",
        },
      ]}
    />
  ),
};
