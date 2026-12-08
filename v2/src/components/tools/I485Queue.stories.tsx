import type { Meta, StoryObj } from "@storybook/nextjs-vite";

import { CELLS } from "@/lib/samples/i485Cells";
import { I485QueuePosition } from "./I485QueuePosition";

/** Where a priority date stands among the pending employment-based I-485s, from USCIS's inventory cells (the shared
 *  sample, USCIS's release of Aug 5, 2026). */
const meta = {
  title: "Tools/I485Queue",
  component: I485QueuePosition,
  parameters: { layout: "padded", nextjs: { appDirectory: true } },
  tags: ["autodocs"],
  args: {
    cells: CELLS,
    options: [
      { country: "India", categories: ["EB3", "EB1", "EB2"] },
      { country: "Rest of the World", categories: ["EB2"] },
    ],
    asOf: "2026-08-05",
    trend: [
      { asOf: "2026-06-06", total: 283367 },
      { asOf: "2026-07-06", total: 264158 },
      { asOf: "2026-08-05", total: 263975 },
    ],
    filingChart: {
      EB1: { worldwide: "C", china: "01DEC23", india: "01DEC23", mexico: "C", philippines: "C" },
      EB2: { worldwide: "C", china: "01JAN22", india: "15JAN15", mexico: "C", philippines: "C" },
      EB3: { worldwide: "C", china: "08JAN22", india: "15JAN15", mexico: "C", philippines: "01JAN24" },
    },
    filingChartMonth: "2026-09",
  },
} satisfies Meta<typeof I485QueuePosition>;

export default meta;
type Story = StoryObj<typeof meta>;

export const PlaceInLine: Story = {};
