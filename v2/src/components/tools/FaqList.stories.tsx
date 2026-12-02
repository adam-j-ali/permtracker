import type { Meta, StoryObj } from "@storybook/nextjs-vite";

import { FaqList } from "./FaqList";

/** A page's questions, each answer in a fold, the first open unless the page says otherwise. */
const meta = {
  title: "Data/FaqList",
  component: FaqList,
  parameters: { layout: "padded" },
  tags: ["autodocs"],
  args: {
    items: [
      { q: "Which month is DOL processing PERM applications from now?", a: "The oldest filing month DOL has decided fewer than half of, read every day from DOL's own case statuses." },
      { q: "How many PERM cases did DOL decide today?", a: "The board's today section counts them as DOL publishes them, read about every 15 minutes during the day." },
    ],
  },
} satisfies Meta<typeof FaqList>;

export default meta;
type Story = StoryObj<typeof meta>;

export const FirstOpen: Story = {};
export const AllShut: Story = { args: { openFirst: false } };
