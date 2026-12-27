import type { Meta, StoryObj } from "@storybook/nextjs-vite";

import { WithoutSearchParams } from "@/hooks/useUrlSearchParams";
import { CalculatorTour } from "./CalculatorTour";
import { CompareMyOffer } from "./CompareMyOffer";
import { DataTour } from "./DataTour";
import { JobChangeCheck } from "./JobChangeCheck";
import { VisaChooser } from "./VisaChooser";
import { WageLevelsTool } from "./WageLevelsTool";

/** The guided tools: which green card fits, whether a job change keeps the case, and the tours of the data and the
 *  calculators. */
const meta = {
  title: "Tools/Guides",
  component: VisaChooser,
  parameters: { layout: "padded" },
  tags: ["autodocs"],
} satisfies Meta<typeof VisaChooser>;

export default meta;
type Story = StoryObj<typeof meta>;

export const WhichGreenCard: Story = {};

export const WhichGreenCardSelfPetition: Story = { args: { sponsor: "self" } };

export const JobChange: Story = { render: () => <JobChangeCheck /> };

export const TheDataTour: Story = { render: () => <DataTour /> };

export const TheCalculatorTour: Story = { render: () => <CalculatorTour field={[{ href: "/lca-wages", name: "H-1B salaries", does: "What certified H-1B jobs pay, by occupation and state." }]} /> };

export const CompareAnOffer: Story = {
  render: () => (
    <WithoutSearchParams>
      <CompareMyOffer
        occupations={[
          { value: "15-1252", label: "Software Developers", n: 1200 },
          { value: "15-2051", label: "Data Scientists", n: 300 },
        ]}
        states={[
          { value: "CA", label: "California", n: 900 },
          { value: "TX", label: "Texas", n: 500 },
        ]}
      />
    </WithoutSearchParams>
  ),
};

export const WageLevels: Story = { render: () => <WageLevelsTool /> };
