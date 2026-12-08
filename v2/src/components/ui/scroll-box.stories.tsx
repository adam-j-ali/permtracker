import type { Meta, StoryObj } from "@storybook/nextjs-vite";

import { ScrollBox } from "./scroll-box";

/** A table wider than a phone scrolls inside its own box, never the page. */
const meta = {
  title: "UI/ScrollBox",
  component: ScrollBox,
  parameters: { layout: "padded" },
  tags: ["autodocs"],
} satisfies Meta<typeof ScrollBox>;

export default meta;
type Story = StoryObj<typeof meta>;

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

export const WideTable: Story = {
  args: {
    label: "PERM decisions by month",
    children: (
      <table className="w-full border border-border text-sm">
        <thead>
          <tr>
            <th className="border border-border px-3 py-2 text-left">Program </th>
            {MONTHS.map((m) => (
              <th key={m} className="border border-border px-3 py-2 text-right">
                {m}{" "}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          <tr>
            <td className="border border-border px-3 py-2">PERM </td>
            {MONTHS.map((m, i) => (
              <td key={m} className="border border-border px-3 py-2 text-right">
                {(9000 + i * 150).toLocaleString("en-US")}{" "}
              </td>
            ))}
          </tr>
        </tbody>
      </table>
    ),
  },
};
