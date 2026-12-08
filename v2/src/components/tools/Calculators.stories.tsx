import type { Meta, StoryObj } from "@storybook/nextjs-vite";

import { WithoutSearchParams } from "@/hooks/useUrlSearchParams";
import { AsylumClockCalculator } from "./AsylumClockCalculator";
import { CapGapPart, OptDaysPart, OptJobDaysPart } from "./CapGapCalculator";
import { CaseNumberAnatomy } from "./CaseNumberAnatomy";
import { CspaCalculator } from "./CspaCalculator";
import { EadExtensionCalculator } from "./EadExtensionCalculator";
import { GreenCardFeesCalculator } from "./GreenCardFeesCalculator";
import { H1bLotteryCalculator } from "./H1bLotteryCalculator";
import { PermDeadlineCalculator } from "./PermDeadlineCalculator";
import { H1bMaxOutCalculator } from "./H1bMaxOutCalculator";
import { I751WindowCalculator } from "./I751WindowCalculator";
import { N400EarlyFilingCalculator } from "./N400EarlyFilingCalculator";
import { PendingExtensionCalculator } from "./PendingExtensionCalculator";
import { PremiumClock } from "./PremiumClock";
import { PriorityDateRetentionCalculator } from "./PriorityDateRetentionCalculator";
import { PwdValidityCalculator } from "./PwdValidityCalculator";
import { RfiDeadlineCalculator } from "./RfiDeadlineCalculator";
import { UscisRfeDeadlineCalculator } from "./UscisRfeDeadlineCalculator";

/** The date tools: each works out its deadline from the dates a reader types, with the rule behind it. */
const meta = {
  title: "Tools/Calculators",
  component: PwdValidityCalculator,
  parameters: { layout: "padded" },
  tags: ["autodocs"],
} satisfies Meta<typeof PwdValidityCalculator>;

export default meta;
type Story = StoryObj<typeof meta>;

export const WageDetermination: Story = {};

export const RequestForInformation: Story = { render: () => <RfiDeadlineCalculator /> };

export const PendingExtension: Story = { render: () => <PendingExtensionCalculator /> };

export const ConditionsRemoval: Story = { render: () => <I751WindowCalculator /> };

export const CaseNumberParts: Story = { render: () => <CaseNumberAnatomy id="story-case-number" /> };

export const PriorityDateKept: Story = { render: () => <PriorityDateRetentionCalculator /> };

export const H1bSixYears: Story = { render: () => <H1bMaxOutCalculator /> };

export const CitizenshipEarlyFiling: Story = { render: () => <N400EarlyFilingCalculator /> };

export const UscisEvidenceRequest: Story = { render: () => <UscisRfeDeadlineCalculator /> };

export const PremiumProcessingClock: Story = { render: () => <PremiumClock /> };

export const WorkPermitExtension: Story = { render: () => <EadExtensionCalculator /> };

export const AsylumClock: Story = { render: () => <AsylumClockCalculator /> };

export const GreenCardFees: Story = { render: () => <GreenCardFeesCalculator /> };

export const CapGap: Story = {
  render: () => (
    <div className="space-y-8">
      <CapGapPart /> <OptJobDaysPart /> <OptDaysPart />
    </div>
  ),
};

export const ChildStatusAge: Story = {
  render: () => <CspaCalculator employmentCategories={["EB1", "EB2", "EB3"]} familyCategories={["F1", "F2A", "F2B"]} />,
};

export const LotteryOdds: Story = {
  render: () => (
    <WithoutSearchParams>
      <H1bLotteryCalculator />
    </WithoutSearchParams>
  ),
};

export const PermDeadlines: Story = { render: () => <PermDeadlineCalculator /> };
