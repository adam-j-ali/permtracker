import type { Meta, StoryObj } from "@storybook/nextjs-vite";

import { AddToMyCases } from "./AddToMyCases";
import { CertifiedNextWatch } from "./CertifiedNextWatch";
import { ReceiptNextStep } from "./ReceiptNextStep";
import { BulletinNextStep, ConsulateNextStep } from "./StepNextBoxes";

/** The boxes that say what comes next on a step's page: watch the receipt, the bulletin or the consulate, or keep the case. */
const meta = {
  title: "Tools/NextSteps",
  component: ReceiptNextStep,
  parameters: { layout: "padded" },
  tags: ["autodocs"],
} satisfies Meta<typeof ReceiptNextStep>;

export default meta;
type Story = StoryObj<typeof meta>;

export const WatchTheReceipt: Story = {};

export const WatchTheBulletin: Story = { render: () => <BulletinNextStep /> };

export const WatchTheConsulate: Story = { render: () => <ConsulateNextStep /> };

export const AfterCertification: Story = {
  render: () => <CertifiedNextWatch anchorId="story-next" filingDate="2026-03-30" />,
};

export const KeepTheCase: Story = {
  render: () => (
    <AddToMyCases
      record={{
        caseNumber: "G-100-26030-700001",
        employer: "An Employer LLC",
        title: "Software Developer",
        filed: "2026-03-30",
        decided: "2026-11-02",
        outcome: "CERTIFIED",
      }}
    />
  ),
};
