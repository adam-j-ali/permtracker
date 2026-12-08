import type { Meta, StoryObj } from "@storybook/nextjs-vite";

import { IndexFigures, IndexHeader, IndexLookup, IndexSearch, type IndexFigure } from "./IndexHeader";

/** The top of a list page: its title, one line on what the list is, the way in, and its summary figures. The
 *  figures are sample data. */
const meta = {
  title: "Data/IndexHeader",
  component: IndexHeader,
  parameters: { layout: "padded" },
  tags: ["autodocs"],
  args: { title: "", lede: "" },
} satisfies Meta<typeof IndexHeader>;

export default meta;
type Story = StoryObj<typeof meta>;

const FIGURES: IndexFigure[] = [
  {
    label: "Employers listed",
    value: "12,480",
    kind: "official",
    note: "Sample figure",
    trend: { text: "Up 4% on last year", dir: "up", tone: "info" },
    spark: [9800, 10400, 11100, 11900, 12480],
  },
  {
    label: "Decided and certified",
    value: "91%",
    kind: "measured",
    note: "Sample figure",
    split: {
      parts: [
        { value: 91, tone: "good" },
        { value: 6, tone: "bad" },
        { value: 3, tone: "withdrawn" },
      ],
      label: "91 of 100 sample decisions certified, 6 denied and 3 withdrawn",
    },
  },
  { label: "Still waiting", value: "3,215", kind: "measured", href: "#waiting", note: "Sample figure" },
];

export const ListTop: Story = {
  args: {
    title: "PERM employers",
    lede: "Every employer that filed for a green card, with its filings and how they were decided.",
    figures: FIGURES,
    aside: (
      <IndexSearch title="Find an employer" action="#all" placeholder="Employer name" note="Filters the list below." />
    ),
  },
};

export const FiguresAlone: Story = {
  render: () => <IndexFigures figures={FIGURES} />,
};

export const ProgramLookup: Story = {
  render: () => (
    <IndexLookup
      title="Your wage request number"
      example="P-100-26100-000001"
      source="storybook"
      program="pwd"
      note="A wage request number starts with P-100."
    />
  ),
};
