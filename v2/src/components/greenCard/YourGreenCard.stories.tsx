import type { Meta, StoryObj } from "@storybook/nextjs-vite";

import { CONSULATE_PAUSED, I140_REGULAR, I485_FIELD_OFFICE, PERM_WAITING } from "./samples";
import { YourGreenCard } from "./YourGreenCard";

/**
 * "Your green card", the home for a person waiting on their own case, drawn for four made-up people at four steps.
 * Every number here is impossible on purpose (all zeros), and every figure is a sample: never a reader's case or an
 * agency's own count.
 */

const meta = {
  title: "App/YourGreenCard",
  component: YourGreenCard,
  parameters: { layout: "padded" },
  tags: ["autodocs"],
  args: { data: PERM_WAITING },
} satisfies Meta<typeof YourGreenCard>;

export default meta;
type Story = StoryObj<typeof meta>;

export const WaitingAtDol: Story = { args: { data: PERM_WAITING } };
export const RegularI140: Story = { args: { data: I140_REGULAR } };
export const I485AtFieldOffice: Story = { args: { data: I485_FIELD_OFFICE } };
export const ConsulatePaused: Story = { args: { data: CONSULATE_PAUSED } };
