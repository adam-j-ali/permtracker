import type { Meta, StoryObj } from "@storybook/nextjs-vite";

import { DataShell } from "./DataShell";

/** The shell around a data page's content: off the data pages it puts the trail above the page. (The left rail draws
 *  only on a data page's own path, which the tests' navigation mock fixes at "/", so it has no story of its own.) */
const meta = {
  title: "Tools/DataFrame",
  component: DataShell,
  parameters: { layout: "padded", nextjs: { appDirectory: true } },
  tags: ["autodocs"],
  args: { children: <p className="text-base">A data page&apos;s content sits here.</p> },
} satisfies Meta<typeof DataShell>;

export default meta;
type Story = StoryObj<typeof meta>;

export const TheShell: Story = {};
