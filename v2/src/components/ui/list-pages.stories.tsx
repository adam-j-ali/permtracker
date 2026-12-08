import type { Meta, StoryObj } from "@storybook/nextjs-vite";

import { ListPages } from "./list-pages";

/** The pager under every long list: a short page sized for the screen, the pages, and how many to show. */
const meta = {
  title: "UI/ListPages",
  component: ListPages,
  parameters: { layout: "padded" },
  tags: ["autodocs"],
} satisfies Meta<typeof ListPages>;

export default meta;
type Story = StoryObj<typeof meta>;

const ITEMS = Array.from({ length: 34 }, (_, i) => `Filing month ${i + 1}`);

export const ThirtyFourRows: Story = {
  args: { listId: "story-list", total: ITEMS.length, perPage: 10, phonePerPage: 5, noun: "months" },
  render: (args) => (
    <div>
      <ol id="story-list" className="divide-y-2 divide-border border-y-2 border-border">
        {ITEMS.map((t) => (
          <li key={t} className="py-2">
            {" "}
            {t}
          </li>
        ))}
      </ol>{" "}
      <ListPages {...args} />
    </div>
  ),
};
