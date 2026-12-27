import type { Meta, StoryObj } from "@storybook/nextjs-vite";

import { AnswerDate, AnswerNext } from "./AnswerNext";
import { PwdLikelySection } from "./PwdLikelySection";

/** A case's estimate and how far along it is, and the level DOL will likely give a job from the employer's past
 *  wage requests. Sample figures only. */
const meta = {
  title: "Tools/Estimates",
  component: AnswerNext,
  parameters: { layout: "padded" },
  tags: ["autodocs"],
  args: { caseNumber: "G-100-26030-700001", program: "perm" },
} satisfies Meta<typeof AnswerNext>;

export default meta;
type Story = StoryObj<typeof meta>;

export const WithADate: Story = {
  render: () => (
    <AnswerDate
      date="October 26, 2027"
      progress={{ daysLeft: 20, daysPassed: 400, totalDays: 420, passedPct: 95 }}
      near={{ w: { opens: "2027-10-16", to: "2027-11-05" }, today: "2027-10-06" }}
      note="Worked out from the sample case's filing date and the pace of recent decisions."
    />
  ),
};

export const NoDateYet: Story = {
  args: { note: "No estimate yet: the filing month's cases haven't started to be decided." },
};

export const LikelyLevel: Story = {
  render: () => (
    <PwdLikelySection
      jobTitle="Engineering Manager"
      state={null}
      likely={{
        past: [
          {
            caseNumber: "P-100-26030-700001",
            determinedOn: "2026-06-24",
            socCode: "11-3021",
            socTitle: "Computer and Information Systems Managers",
            level: "IV",
            wage: 210000,
            wageUnit: "YEAR",
            worksiteCity: "Boston",
            worksiteState: "MA",
            education: "Bachelor's",
            experienceMonths: 72,
          },
        ],
        soc: { code: "11-3021", title: "Computer and Information Systems Managers", basis: "employer", share: 1 },
        area: { code: "71654", name: "Boston-Cambridge-Newton", city: "Boston, MA", jobs: 1 },
        levels: {
          wageYear: 2026,
          yearly: [150000, 180000, 210000, 240000],
          levels: [null, null, null, null],
          annual: false,
          label: null,
        },
      }}
    />
  ),
};
