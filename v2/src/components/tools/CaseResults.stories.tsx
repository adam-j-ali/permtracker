import { useState } from "react";
import type { Meta, StoryObj } from "@storybook/nextjs-vite";

import { parseCaseNumber } from "@/lib/permCaseNumber";
import { CaseNumberPlate } from "./CaseNumberPlate";
import { StatusHistory } from "./StatusHistory";
import { ViewToggle } from "./ViewToggle";

/** The parts of a case's result: its number read part by part, every status our checks saw, and a view switch. */
const meta = {
  title: "Tools/CaseResults",
  component: StatusHistory,
  parameters: { layout: "padded" },
  tags: ["autodocs"],
  args: { events: null },
} satisfies Meta<typeof StatusHistory>;

export default meta;
type Story = StoryObj<typeof meta>;

export const EveryStatus: Story = {
  args: {
    filedOn: "2026-03-30",
    events: [
      { at: Date.UTC(2026, 8, 14, 15), from: "IN PROCESS", to: "ANALYST REVIEW" },
      { at: Date.UTC(2026, 10, 2, 15), from: "ANALYST REVIEW", to: "CERTIFIED" },
    ],
  },
};

export const NumberParts: Story = {
  render: () => <CaseNumberPlate parsed={parseCaseNumber("G-100-26030-700001")!} />,
};

function Toggle() {
  const [view, setView] = useState<"list" | "chart">("list");
  return (
    <ViewToggle
      label="Show the cases as"
      value={view}
      onChange={setView}
      options={[
        { value: "list", label: "A list" },
        { value: "chart", label: "A chart" },
      ]}
    />
  );
}

export const ListOrChart: Story = { render: () => <Toggle /> };
