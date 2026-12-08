import type { Meta, StoryObj } from "@storybook/nextjs-vite";

import { CalculatorTour } from "./CalculatorTour";
import { DataTour } from "./DataTour";
import { JobChangeCheck } from "./JobChangeCheck";
import { VisaChooser } from "./VisaChooser";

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

export const TheCalculatorTour: Story = { render: () => <CalculatorTour /> };
