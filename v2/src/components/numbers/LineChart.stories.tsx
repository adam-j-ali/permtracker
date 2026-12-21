import type { Meta, StoryObj } from "@storybook/nextjs-vite";

import { LineChart, type LinePoint } from "./LineChart";

/**
 * The shared line: a count over days, as the PERM queue board draws it. A made-up series (it never matches DOL's own
 * figures): 60 days of a queue drifting down, its last point a live reading.
 */

const QUEUE: LinePoint[] = Array.from({ length: 60 }, (_, i) => {
  const d = new Date(Date.UTC(2026, 9, 1 + i));
  return { date: d.toISOString().slice(0, 10), value: Math.round(90_000 - i * 140 + Math.sin(i / 4) * 900) };
});

const meta = {
  title: "Numbers/LineChart",
  component: LineChart,
  parameters: { layout: "padded" },
  args: { points: QUEUE, label: "Cases in review at the end of each day (made up)", noun: "cases", nowLabel: "Now" },
} satisfies Meta<typeof LineChart>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Queue: Story = {};
