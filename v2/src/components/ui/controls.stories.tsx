import type { Meta, StoryObj } from "@storybook/nextjs-vite";

import { Checkbox } from "./checkbox";
import { Label } from "./label";
import { Popover, PopoverContent, PopoverTrigger } from "./popover";
import { PrintButton } from "./print-button";
import { SubmitSpinner } from "./submit-spinner";
import { Textarea } from "./textarea";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "./tooltip";

/** The form controls and small pieces the forms, tools and settings share, each with its label. */
const meta = {
  title: "UI/Controls",
  component: Textarea,
  parameters: { layout: "padded" },
  tags: ["autodocs"],
} satisfies Meta<typeof Textarea>;

export default meta;
type Story = StoryObj<typeof meta>;

export const LongAnswer: Story = {
  render: () => (
    <div className="grid max-w-md gap-2">
      <Label htmlFor="story-note">What happened with your case?</Label>{" "}
      <Textarea id="story-note" rows={4} placeholder="Your notes stay with your case." />
    </div>
  ),
};

export const Tick: Story = {
  render: () => (
    <div className="flex min-h-11 items-center gap-3">
      <Checkbox id="story-tick" defaultChecked />{" "}
      <Label htmlFor="story-tick">Email me when my case moves</Label>
    </div>
  ),
};

export const HoverAndOpen: Story = {
  render: () => (
    <TooltipProvider>
      <div className="flex flex-wrap items-center gap-4">
        <Tooltip>
          <TooltipTrigger className="min-h-11 border-2 border-border px-3">What is a PWD?</TooltipTrigger>{" "}
          <TooltipContent>A prevailing wage determination: DOL&apos;s wage for the job.</TooltipContent>
        </Tooltip>{" "}
        <Popover>
          <PopoverTrigger className="min-h-11 border-2 border-border px-3">How this is counted</PopoverTrigger>{" "}
          <PopoverContent>Every decision DOL recorded, by the day it was made.</PopoverContent>
        </Popover>
      </div>
    </TooltipProvider>
  ),
};

export const PrintAndWait: Story = {
  render: () => (
    <div className="flex items-center gap-4">
      <PrintButton />{" "}
      <span className="inline-flex items-center gap-2">
        <SubmitSpinner /> Saving
      </span>
    </div>
  ),
};
