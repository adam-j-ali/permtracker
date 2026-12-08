import type { Meta, StoryObj } from "@storybook/nextjs-vite";

import { CaseNumberAnatomy } from "./CaseNumberAnatomy";
import { I751WindowCalculator } from "./I751WindowCalculator";
import { PendingExtensionCalculator } from "./PendingExtensionCalculator";
import { PwdValidityCalculator } from "./PwdValidityCalculator";
import { RfiDeadlineCalculator } from "./RfiDeadlineCalculator";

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
