import type { Meta, StoryObj } from "@storybook/nextjs-vite";

import { CiteThis } from "./CiteThis";
import { EmptyState } from "./EmptyState";
import { MoreText } from "./MoreText";
import { PageBasics } from "./PageBasics";
import { ToolPageFooter } from "@/components/tools/ToolPageFooter";
import { AlertMark, CaveatBox, NoteBanner } from "@/components/ui/note";

/** The notes and endings a data page carries: a note band, a caveat, a note that opens for more, a box for nothing
 *  to show yet, the citation fold, the FAQs and the related reading at a tool's foot. */
const meta = {
  title: "Data/Notes",
  component: NoteBanner,
  parameters: { layout: "padded" },
  tags: ["autodocs"],
  args: { children: null },
} satisfies Meta<typeof NoteBanner>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Banner: Story = {
  args: { children: <p>This list counts each filing once, under the employer name as it was filed.</p> },
};

export const BannerWithMark: Story = {
  args: { alert: true, children: <p>The newest month is still filling in, so its figure will rise.</p> },
};

export const Caveat: Story = {
  render: () => (
    <div className="grid max-w-2xl gap-4">
      <CaveatBox title="What this page can't tell you">
        <p>A filing shows the employer applied. It doesn&apos;t show whether the employer is hiring today.</p>
      </CaveatBox>{" "}
      <p className="flex items-center gap-2 text-base">
        <AlertMark /> The mark alone, beside a line that changes how the figures read.
      </p>
    </div>
  ),
};

export const NoteWithMore: Story = {
  render: () => (
    <MoreText gist="Each figure counts decided cases only.">
      <p>Cases still waiting have no outcome yet, so they join the figures once they&apos;re decided.</p>{" "}
      <p>Withdrawn cases count as outcomes too.</p>
    </MoreText>
  ),
};

export const NothingYet: Story = {
  render: () => (
    <div className="grid max-w-2xl gap-4">
      <EmptyState title="No filings in the last 12 months" spot="empty-cases" action={{ href: "#all", label: "See every year" }}>
        This employer&apos;s older filings are listed under each year.
      </EmptyState>{" "}
      <EmptyState title="Nothing loaded yet" heading="h3">
        The list fills in once the next check finishes.
      </EmptyState>
    </div>
  ),
};

export const Citation: Story = {
  render: () => <CiteThis dataThrough="November 30, 2026" />,
};

export const Questions: Story = {
  render: () => <PageBasics page="perm-employers" />,
};

export const OwnQuestions: Story = {
  render: () => (
    <PageBasics
      page="story"
      title="About this list"
      entries={[
        { q: "What does each row show?", a: "One employer, its filings and how they were decided." },
        { q: "How is the list sorted?", a: "By the number of filings, most first. Each column's heading sorts by it." },
      ]}
    />
  ),
};

export const RelatedReading: Story = {
  render: () => (
    <ToolPageFooter
      reading={[
        { href: "/guides/complete-perm-filing-guide", label: "The PERM filing guide", note: "Every step from the wage request to the decision." },
        { href: "/guides/compute-every-perm-deadline", label: "Every PERM deadline", note: "How each date follows from the one before it." },
        { href: "/guides/find-your-dol-case-number", label: "Find your DOL case number", note: "Where the number is printed, and what to do without it." },
      ]}
    />
  ),
};
