import type { Meta, StoryObj } from "@storybook/nextjs-vite";

import type { BulletinMonth } from "@/lib/perm";
import { PriorityDateEstimator } from "./PriorityDateEstimator";

/** When a priority date could become current, read against a run of bulletins. Sample cutoffs, never a real bulletin. */
const bulletin = (month: string, eb2india: string): BulletinMonth => ({
  bulletinMonth: month,
  finalAction: { EB2: { india: eb2india, worldwide: "C" }, EB1: { india: "01JAN23", worldwide: "C" } },
  datesForFiling: { EB2: { india: "01JAN15", worldwide: "C" }, EB1: { india: "01JUN23", worldwide: "C" } },
});

const meta = {
  title: "Tools/PriorityDate",
  component: PriorityDateEstimator,
  parameters: { layout: "padded" },
  tags: ["autodocs"],
  args: {
    bulletins: [
      bulletin("2026-03", "01JAN14"),
      bulletin("2026-04", "15JUL14"),
      bulletin("2026-05", "15JUL14"),
      bulletin("2026-06", "01SEP13"),
      bulletin("2026-07", "U"),
    ],
    categoryCodes: ["EB1", "EB2"],
    today: "2026-08-25",
  },
} satisfies Meta<typeof PriorityDateEstimator>;

export default meta;
type Story = StoryObj<typeof meta>;

export const WhenCurrent: Story = {};
