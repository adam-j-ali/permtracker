import type { Meta, StoryObj } from "@storybook/nextjs-vite";

import { CaseLookupForm } from "./CaseLookupForm";
import { CaseNextStep } from "./CaseNextStep";
import { FinderDock, FinderDockPanel } from "./FinderDock";
import { TimelinePictureLink } from "./TimelinePictureLink";
import { UscisReceiptForm } from "./UscisReceiptForm";
import { EXAMPLE_RECEIPT } from "@/lib/uscis/exampleReceipts";

/** The boxes that take a number: the DOL case box, the same box with its question, the case box under a dock that
 *  holds its finder, the USCIS receipt box, and the way to a timeline picture. */
const meta = {
  title: "Tools/CaseBoxes",
  component: CaseLookupForm,
  parameters: { layout: "padded" },
  tags: ["autodocs"],
  args: { source: "storybook" },
} satisfies Meta<typeof CaseLookupForm>;

export default meta;
type Story = StoryObj<typeof meta>;

export const CaseBox: Story = {};

export const CaseBoxFilledIn: Story = {
  args: { defaultValue: "G-100-26030-700001", footnote: "Free, and no account needed." },
};

export const NameOrNumber: Story = {
  args: { names: true, label: "Case number or employer", stack: true },
};

export const WithItsQuestion: Story = {
  render: () => (
    <CaseNextStep
      question="Waiting on a case with An Employer LLC?"
      employerName="An Employer LLC"
      source="storybook"
      extra={{ href: "#follow", label: "Follow this employer by email" }}
    />
  ),
};

export const UnderADock: Story = {
  render: () => (
    <FinderDock>
      <div className="max-w-sm">
        <CaseLookupForm source="storybook" stack />
      </div>{" "}
      <FinderDockPanel className="mt-6" />
    </FinderDock>
  ),
};

export const ReceiptBox: Story = {
  render: () => <UscisReceiptForm />,
};

export const ReceiptBoxFilledIn: Story = {
  render: () => <UscisReceiptForm defaultValue={EXAMPLE_RECEIPT} live />,
};

export const TimelinePicture: Story = {
  render: () => <TimelinePictureLink />,
};
