import type { Meta, StoryObj } from "@storybook/nextjs-vite";

import { lineSnapshot, twoLines } from "@/lib/samples/greenCardLine";
import { Eb2VsEb3 } from "./Eb2VsEb3";
import { GreenCardLine } from "./GreenCardLine";

/** The green card line: how many people stand ahead of a priority date and how long that could take, and EB-2 against
 *  EB-3 for one date. Made-up lines from the shared sample, never real figures. */
const meta = {
  title: "Tools/GreenCardLines",
  component: GreenCardLine,
  parameters: { layout: "padded" },
  tags: ["autodocs"],
  args: { snapshot: lineSnapshot(), pace: {}, defaultCategory: "EW3", defaultCountry: "worldwide" },
} satisfies Meta<typeof GreenCardLine>;

export default meta;
type Story = StoryObj<typeof meta>;

export const PeopleAhead: Story = {};

export const Eb2AgainstEb3: Story = { render: () => <Eb2VsEb3 today="2031-06-01" snapshot={twoLines(5000, 1000)} /> };
