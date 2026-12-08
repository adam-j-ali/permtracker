import { useState } from "react";
import type { Meta, StoryObj } from "@storybook/nextjs-vite";

import { CharLimit } from "./char-limit";
import { ChoiceRadios } from "./choice-radios";
import { ChoiceRow } from "./choice-row";
import { CopyButton } from "./copy-button";
import { FilterFold } from "./filter-fold";
import { Input } from "./input";
import { Label } from "./label";
import { PasswordInput } from "./password-input";
import { Switch } from "./switch";
import { Textarea } from "./textarea";

/** The choices and fields the forms and filters share: a row of buttons, radios that work without scripts, a
 *  switch, a field that counts its characters, a password with its eye, the copy button and a fold of filters. */
const meta = {
  title: "UI/Choices",
  component: ChoiceRadios,
  parameters: { layout: "padded" },
  tags: ["autodocs"],
  args: { legend: "", name: "", options: [], defaultValue: "" },
} satisfies Meta<typeof ChoiceRadios>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Radios: Story = {
  args: {
    legend: "Count cases by when they were",
    name: "story-lens",
    options: [
      { value: "filed", label: "Filed" },
      { value: "decided", label: "Decided" },
    ],
    defaultValue: "filed",
  },
};

function PickAPeriod() {
  const [grain, setGrain] = useState<"month" | "quarter" | "fy">("month");
  return (
    <ChoiceRow
      label="Period"
      options={[
        { value: "month", label: "Month" },
        { value: "quarter", label: "Quarter" },
        { value: "fy", label: "Fiscal year" },
      ]}
      value={grain}
      onChange={setGrain}
    />
  );
}

export const ButtonRow: Story = {
  render: () => <PickAPeriod />,
};

function EmailSwitch() {
  const [on, setOn] = useState(true);
  return (
    <div className="flex min-h-11 items-center gap-3">
      <Switch id="story-switch" checked={on} onCheckedChange={setOn} />{" "}
      <Label htmlFor="story-switch">Weekly summary email</Label>
    </div>
  );
}

export const OnAndOff: Story = {
  render: () => <EmailSwitch />,
};

export const CountedField: Story = {
  render: () => (
    <div className="grid max-w-md gap-2">
      <Label htmlFor="story-counted">Your note</Label>{" "}
      <CharLimit max={200}>
        <Textarea id="story-counted" rows={3} defaultValue={"A note close to its limit. ".repeat(6)} />
      </CharLimit>
    </div>
  ),
};

export const Password: Story = {
  render: () => (
    <div className="grid max-w-sm gap-2">
      <Label htmlFor="story-password">Password</Label>{" "}
      <PasswordInput id="story-password" autoComplete="new-password" />
    </div>
  ),
};

export const Copy: Story = {
  render: () => (
    <div className="flex max-w-xl flex-wrap items-center gap-3">
      <code className="min-w-0 flex-1 text-sm">https://permtracker.app/perm-employers</code>{" "}
      <CopyButton text="https://permtracker.app/perm-employers" label="Copy the link" />
    </div>
  ),
};

export const FiltersFold: Story = {
  render: () => (
    <FilterFold active={1}>
      <div className="grid max-w-sm gap-2">
        <Label htmlFor="story-state">State</Label>{" "}
        <Input id="story-state" defaultValue="California" />
      </div>
    </FilterFold>
  ),
};
