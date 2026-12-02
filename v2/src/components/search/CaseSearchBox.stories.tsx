import type { Meta, StoryObj } from "@storybook/nextjs-vite";

import { CaseSearchBox } from "./CaseSearchBox";

/** The master search's box: a case number opens its case, a receipt the USCIS lookup, anything else is searched. */
const meta = {
  title: "Search/CaseSearchBox",
  component: CaseSearchBox,
  parameters: { layout: "padded" },
  tags: ["autodocs"],
  args: { value: "", onSearch: () => {} },
} satisfies Meta<typeof CaseSearchBox>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Empty: Story = {};
export const WithWords: Story = { args: { value: "Acme Robotics" } };
