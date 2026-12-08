import type { Meta, StoryObj } from "@storybook/nextjs-vite";

import { BulletinPushAlert } from "./BulletinPushAlert";
import { CasePushAlert } from "./CasePushAlert";
import { EmployerPushAlert, QueuePushAlert } from "./QueueEmployerPushAlerts";
import {
  BlockTelegramAlert,
  BulletinTelegramAlert,
  CaseTelegramAlert,
  EmployerTelegramAlert,
  QueueTelegramAlert,
  ReceiptTelegramAlert,
} from "./TelegramAlert";
import { BlockPushAlert, ReceiptPushAlert } from "./UscisPushAlerts";
import { EXAMPLE_RECEIPT } from "@/lib/uscis/exampleReceipts";

/** The other ways to hear of a move, folded under each email form: a Telegram message, and a browser notification
 *  where the browser can take one. Each draws only where the site's form relay is set. */
const meta = {
  title: "Tools/OtherChannels",
  component: CaseTelegramAlert,
  parameters: { layout: "padded" },
  tags: ["autodocs"],
  args: { caseNumber: "G-100-26030-700001" },
} satisfies Meta<typeof CaseTelegramAlert>;

export default meta;
type Story = StoryObj<typeof meta>;

export const TelegramForACase: Story = {};

export const TelegramForEveryKind: Story = {
  render: () => (
    <div className="grid gap-2">
      <ReceiptTelegramAlert receipt={EXAMPLE_RECEIPT} />{" "}
      <BlockTelegramAlert block="EAC35123" form="I-140" />{" "}
      <BulletinTelegramAlert category="EB2" country="india" />{" "}
      <QueueTelegramAlert queue="perm" filingMonth="2026-03" />{" "}
      <EmployerTelegramAlert slug="an-employer-llc" />
    </div>
  ),
};

export const BrowserNotifications: Story = {
  render: () => (
    <div className="grid gap-2">
      <CasePushAlert caseNumber="G-100-26030-700001" />{" "}
      <ReceiptPushAlert receipt={EXAMPLE_RECEIPT} />{" "}
      <BlockPushAlert block="EAC35123" form="I-140" />{" "}
      <BulletinPushAlert category="EB2" country="india" />{" "}
      <QueuePushAlert queue="perm" filingMonth="2026-03" />{" "}
      <EmployerPushAlert slug="an-employer-llc" />
    </div>
  ),
};
