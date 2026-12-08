import type { Meta, StoryObj } from "@storybook/nextjs-vite";

import { WithoutSearchParams } from "@/hooks/useUrlSearchParams";
import { UscisCaseTimeline, type InquiryRow } from "./UscisCaseTimeline";

/** When USCIS takes a question about a case, by form, category and office, beside its posted time and the quarter's
 *  median. Sample rows in the page's own shape. */
const row = (over: Partial<InquiryRow>): InquiryRow => ({
  form: "I-485",
  subtype: "131A",
  label: "Employment-based adjustment applications",
  office: "FOD",
  officeLabel: "All field offices",
  requestDate: "2025-04-21",
  posted: 9.5,
  postedText: "9.5 Months",
  median: { months: 6, quarter: "FY2026 Q3 (Apr to Jun 2026)" },
  ...over,
});

const ROWS: InquiryRow[] = [
  row({}),
  row({ office: "SCD", officeLabel: "Service Center Operations", requestDate: "2022-10-28", posted: 42.5, postedText: "42.5 Months" }),
  row({ form: "I-140", subtype: "136A-E21", label: "Advanced degree or exceptional ability (E21)", office: "SCD", officeLabel: "Service Center Operations", requestDate: "2025-06-02", posted: 8, postedText: "8 Months", median: null }),
];

const NAMES = { "I-485": "Application to Register Permanent Residence or Adjust Status", "I-140": "Immigrant Petition for Alien Workers" };

function Timeline() {
  return (
    <WithoutSearchParams>
      <UscisCaseTimeline rows={ROWS} published="2026-10-19" formNames={NAMES} />
    </WithoutSearchParams>
  );
}

const meta = {
  title: "Tools/UscisTimeline",
  component: Timeline,
  parameters: { layout: "padded" },
  tags: ["autodocs"],
} satisfies Meta<typeof Timeline>;

export default meta;
type Story = StoryObj<typeof meta>;

export const WhenToAsk: Story = {};
