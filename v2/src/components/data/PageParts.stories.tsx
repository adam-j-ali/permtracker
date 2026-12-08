import type { Meta, StoryObj } from "@storybook/nextjs-vite";

import { FinePrint } from "./FinePrint";
import { Fold, FoldList } from "./Fold";
import { PageSection } from "./PageSection";
import { RecordList } from "./RecordList";
import { SplitColumns } from "./SplitColumns";
import { NewTabLink } from "@/components/ui/new-tab-link";

/** The page parts every data page is laid out with: a section, a fold, the fine print, a record, two columns. */
const meta = {
  title: "Data/PageParts",
  component: PageSection,
  parameters: { layout: "padded" },
  tags: ["autodocs"],
  args: { title: "", children: null },
} satisfies Meta<typeof PageSection>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Section: Story = {
  args: {
    title: "How long a PERM case takes",
    lede: "DOL's own average and our measured wait, side by side.",
    id: "story-section",
    children: <p className="text-base">A section holds one part of the page, under its own heading.</p>,
  },
};

export const Folds: Story = {
  render: () => (
    <FoldList>
      <Fold title="What counts as a decision" hint="3 kinds">
        <p className="text-base">Certified, denied and withdrawn cases count. Cases still waiting don&apos;t.</p>
      </Fold>{" "}
      <Fold title="Where the figures come from">
        <p className="text-base">
          DOL&apos;s disclosure files, read each quarter, and{" "}
          <NewTabLink href="https://flag.dol.gov/programs/perm">DOL&apos;s PERM page</NewTabLink>.
        </p>
      </Fold>
    </FoldList>
  ),
};

export const TheFinePrint: Story = {
  render: () => (
    <FinePrint summary="Why USCIS's own case page shows a different time">
      <p className="text-base">USCIS posts the time in which it finishes 8 of 10 cases; ours is the middle case.</p>
    </FinePrint>
  ),
};

export const Record: Story = {
  render: () => (
    <RecordList
      rows={[
        { label: "Employer", value: "An Employer LLC" },
        { label: "Case number", value: "G-100-26030-700001", mono: true },
        { label: "Filed", value: "March 30, 2026" },
        { label: "Status", value: "Analyst review" },
      ]}
    />
  ),
};

export const TwoColumns: Story = {
  render: () => (
    <SplitColumns aside={<p className="text-base">Your case: filed March 30, 2026.</p>}>
      <p className="text-base">The main column holds the answer; the side column holds the reader&apos;s own case.</p>
    </SplitColumns>
  ),
};
