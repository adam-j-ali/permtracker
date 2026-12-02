import type { Meta, StoryObj } from "@storybook/nextjs-vite";

import { ShareLine } from "./ShareLine";

/** The day in one line, to paste into a group chat, with the page's address typed out. */
const meta = {
  title: "Data/ShareLine",
  component: ShareLine,
  parameters: { layout: "padded" },
  tags: ["autodocs"],
  args: {
    day: "2026-11-30",
    line: "DOL certified 431 PERM cases on Monday, November 30. 8 in 10 were filed between April 2 and April 24, 2026. 32 denied, 15 withdrawn. Every case: https://permtracker.app/perm-updates/2026-11-30",
  },
} satisfies Meta<typeof ShareLine>;

export default meta;
type Story = StoryObj<typeof meta>;

export const TheDay: Story = {};
