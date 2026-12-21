import { useId, useState } from "react";
import type { Meta, StoryObj } from "@storybook/nextjs-vite";

import { Button } from "@/components/ui/button";
import type { TimelineInput } from "@/lib/communityTimeline";

import { TimelineQuestions } from "./TimelineQuestions";

/** The share form's questions, one a screen, holding their answers here instead of posting them. */
function Form({ start, review }: { start: TimelineInput; review?: unknown }) {
  const uid = useId();
  const [form, setForm] = useState<TimelineInput>(start);
  const [caseNumber, setCaseNumber] = useState("");
  return (
    <form onSubmit={(e) => e.preventDefault()} aria-label="Your timeline" className="max-w-3xl">
      <TimelineQuestions
        uid={uid}
        form={form}
        set={(k, v) => setForm((f) => ({ ...f, [k]: v }))}
        caseNumber={caseNumber}
        onCaseNumber={setCaseNumber}
        review={review}
        finish={<Button type="submit">Save my timeline</Button>}
      />
    </form>
  );
}

const meta = {
  title: "Community/TimelineQuestions",
  component: Form,
  parameters: { layout: "padded" },
  args: { start: { route: "adjustment", public: false } },
} satisfies Meta<typeof Form>;

export default meta;
type Story = StoryObj<typeof meta>;

/** A new timeline: the road first. */
export const FirstQuestion: Story = {};

/** An NIW timeline's answers, its three details among them; each Change opens that detail's own screen. */
export const NiwDetails: Story = {
  args: {
    review: "saved",
    start: {
      route: "adjustment",
      category: "eb2-niw",
      country: "row",
      applicant: "principal",
      i140FiledOn: "2025-01-10",
      i140ApprovedOn: "2025-06-02",
      workField: "life-sciences",
      workSector: "research",
      filedBy: "self",
      public: false,
    },
  },
};

/** A saved timeline opens on its answers, each with a way back to its question. */
export const SavedAnswers: Story = {
  args: {
    review: "saved",
    start: {
      route: "adjustment",
      category: "eb2",
      country: "india",
      fieldOffice: "HAR",
      i140FiledOn: "2024-03-01",
      premium: true,
      i140ApprovedOn: "2024-04-20",
      i485FiledOn: "2024-11-01",
      biometricsOn: "2024-12-05",
      public: false,
    },
  },
};
