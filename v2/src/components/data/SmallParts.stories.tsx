import type { Meta, StoryObj } from "@storybook/nextjs-vite";

import { RequestFailed } from "@/components/tools/RequestFailed";
import { CasePromises } from "@/components/tools/CasePromises";
import { KeepWhole } from "@/components/ui/keep-whole";
import { SortMark } from "@/components/ui/sort-mark";
import { SocCodeText } from "./SocCodeText";
import { YearlyPayNote } from "./YearlyPayNote";

/** The small parts pages print beside their figures: a kept-whole form name, a sort mark, a job code, a pay note,
 *  a failed request said the way the server said it, and what a saved case promises. */
const meta = {
  title: "Data/SmallParts",
  component: RequestFailed,
  parameters: { layout: "padded" },
  tags: ["autodocs"],
  args: { what: "", failure: null },
} satisfies Meta<typeof RequestFailed>;

export default meta;
type Story = StoryObj<typeof meta>;

export const RateLimited: Story = {
  args: {
    what: "The search",
    failure: {
      kind: "rate-limited",
      status: 429,
      message: "Too many searches from this connection. Try again in a minute.",
      retryAfterSec: 60,
    },
    after: "The case lookup above still works.",
  },
};

export const Words: Story = {
  render: () => (
    <div className="space-y-3 text-base">
      <p>
        <KeepWhole>{"An H-1B worker's I-140 can be filed once the PERM is certified."}</KeepWhole>
      </p>{" "}
      <p>
        Filed date <SortMark dir="desc" /> then employer <SortMark dir={null} />
      </p>{" "}
      <p>
        <SocCodeText text="15-1252 Software Developers" />
      </p>{" "}
      <div>
        $120,000 per month <YearlyPayNote wage={120000} unit="Month" />
      </div>
    </div>
  ),
};

export const Promises: Story = {
  render: () => <CasePromises />,
};
