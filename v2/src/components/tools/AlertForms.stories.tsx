import type { Meta, StoryObj } from "@storybook/nextjs-vite";

import { BulletinAlertForm } from "./BulletinAlertForm";
import { CaseAlertForm } from "./CaseAlertForm";
import { CaseListAlertForm } from "./CaseListAlertForm";
import { DigestSignupForm } from "./DigestSignupForm";
import { UscisWatchForm } from "./UscisWatchForm";
import { WatchThisNumber } from "./WatchThisNumber";
import { EXAMPLE_RECEIPT } from "@/lib/uscis/exampleReceipts";

/** The email alert forms: one DOL case, a list of cases, a visa bulletin line, a USCIS receipt and the weekly
 *  summary, and the case's alerts gathered under its result. Each form posts through the site's form relay, so it
 *  draws only where the Convex address is set (Storybook reads it from the environment). */
const meta = {
  title: "Tools/AlertForms",
  component: CaseAlertForm,
  parameters: { layout: "padded" },
  tags: ["autodocs"],
  args: { caseNumber: "G-100-26030-700001" },
} satisfies Meta<typeof CaseAlertForm>;

export default meta;
type Story = StoryObj<typeof meta>;

export const OneCase: Story = {};

export const OneWageRequest: Story = {
  args: { caseNumber: "P-100-26030-700001", program: "pwd" },
};

export const ManyCases: Story = {
  render: () => <CaseListAlertForm source="storybook" />,
};

export const BulletinLine: Story = {
  render: () => <BulletinAlertForm source="storybook" />,
};

export const ReceiptToType: Story = {
  render: () => <UscisWatchForm source="storybook" />,
};

export const ReceiptAlreadyRead: Story = {
  render: () => <UscisWatchForm source="storybook" receipt={EXAMPLE_RECEIPT} />,
};

export const WeeklySummary: Story = {
  render: () => <DigestSignupForm source="storybook" />,
};

export const UnderACaseResult: Story = {
  render: () => <WatchThisNumber caseNumber="G-100-26030-700001" program="perm" />,
};

export const UnderACaseResultInline: Story = {
  render: () => <WatchThisNumber caseNumber="G-100-26030-700001" program="perm" variant="inline" />,
};
