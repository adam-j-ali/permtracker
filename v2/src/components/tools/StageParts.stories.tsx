import type { Meta, StoryObj } from "@storybook/nextjs-vite";

import { CaseNumberField } from "./CaseNumberField";
import { PwdValidityWindow } from "./PwdValidityWindow";
import { SaveDatesAsCase } from "./SaveDatesAsCase";
import { StageClosingBox, StageRoad } from "./StageNextStep";

/** The parts that end a step's page and carry the reader on: the next step's box, the road with this step marked,
 *  the wage request's validity window, a case number field that reads the filing month, and saving typed dates. */
const meta = {
  title: "Tools/StageParts",
  component: StageClosingBox,
  parameters: { layout: "padded" },
  tags: ["autodocs"],
  args: { stage: "perm", source: "story" },
} satisfies Meta<typeof StageClosingBox>;

export default meta;
type Story = StoryObj<typeof meta>;

export const AfterPerm: Story = {};

export const AfterTheI140: Story = { args: { stage: "i140" } };

export const TheRoad: Story = { render: () => <StageRoad stage="i485" pathname="/uscis-processing-times/i-485" /> };

export const WageValidityWindow: Story = { render: () => <PwdValidityWindow /> };

export const NumberField: Story = { render: () => <CaseNumberField onDecode={() => undefined} /> };

export const SaveTheseDates: Story = {
  render: () => <SaveDatesAsCase dates={{ pwd: "2026-01-15", first: "2026-02-01", last: "2026-03-01" }} headingId="story-save" />,
};
