import type { Meta, StoryObj } from "@storybook/nextjs-vite";

import { EmployerWageRequests } from "./EmployerWageRequests";

/** A PERM case's likely wage request: the employer's requests for the same job before the case was filed, the most
 *  likely one named and the others said why they're out. Sample cases only. */
const meta = {
  title: "Tools/EmployerLinks",
  component: EmployerWageRequests,
  parameters: { layout: "padded" },
  tags: ["autodocs"],
  args: {
    employerName: "An Employer LLC",
    jobTitle: "Software Developer",
    found: {
      rows: [
        { caseNumber: "P-100-25300-000001", status: "DETERMINATION ISSUED", filed: "2025-10-27", decided: "2026-02-20", jobTitle: "Software Developer", wage: 132000, wageUnit: "Year" },
        { caseNumber: "P-100-25280-000002", status: "DETERMINATION ISSUED", filed: "2025-10-07", decided: "2026-02-02", jobTitle: "Software Developer", wage: 128500, wageUnit: "Year" },
      ],
      more: false,
      mostLikely: "P-100-25300-000001",
      ruledOut: [{ why: "a different job title", count: 3 }],
    },
  },
} satisfies Meta<typeof EmployerWageRequests>;

export default meta;
type Story = StoryObj<typeof meta>;

export const LikelyWageRequest: Story = {};
