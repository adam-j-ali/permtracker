import type { Meta, StoryObj } from "@storybook/nextjs-vite";

import { WAGE_BAND_EDGES_FINE, bandLabel, type WageBandRate, type WageBandSeries } from "@/lib/wageLadder";

import { DenialByWageBand } from "./DenialByWageBand";

/**
 * Denials by offered wage, eleven bands a fiscal year and pooled, with the earlier years folded. Every figure here is
 * made up (it never matches DOL's own files): a rate that falls with the wage, with one bump.
 */

// The real fine edges (the summary sums them, so the story must use them), the first band open below.
const EDGES = [0, ...WAGE_BAND_EDGES_FINE];
const bands = (seed: number): WageBandRate[] =>
  EDGES.map((from, i) => {
    const to = EDGES[i + 1] ?? null;
    const decided = 4000 + i * 900 + seed * 37;
    const pct = Math.max(0.4, 6 - i * 0.5 + (i === 3 ? 1.2 : 0) + (seed % 3) * 0.2);
    return {
      band: bandLabel(from, to),
      from,
      to,
      decided,
      denied: Math.round((decided * pct) / 100),
      deniedPct: pct,
      interval: { lo: pct * 0.85, hi: pct * 1.15 },
    };
  });

const recent: WageBandSeries[] = ["2024", "2025", "2026"].map((fy, i) => ({ fiscalYear: fy, bands: bands(i + 1) }));
const earlier: WageBandSeries[] = ["2015", "2016", "2017", "2018", "2019", "2020", "2021", "2022", "2023"].map((fy, i) => ({
  fiscalYear: fy,
  bands: bands(i + 7),
  history: true,
}));

const meta = {
  title: "Wages/DenialByWageBand",
  component: DenialByWageBand,
  parameters: { layout: "padded" },
  args: { byYear: [...earlier, ...recent], pooled: bands(4) },
} satisfies Meta<typeof DenialByWageBand>;

export default meta;
type Story = StoryObj<typeof meta>;

export const ByYear: Story = {};
