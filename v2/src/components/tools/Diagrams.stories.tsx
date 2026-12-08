import type { Meta, StoryObj } from "@storybook/nextjs-vite";

import { calculateFilingWindow, calculatePWDExpiration } from "@/lib/perm";
import { DeadlineWindowDiagram } from "./DeadlineWindowDiagram";
import { DenialReach } from "./DenialReach";
import { FieldPosition } from "./FieldPosition";

/** Pictures of a figure in context: a case's deadlines on one line, where denials fall across groups, and where one
 *  value sits among its field. The PERM dates come from the PERM rules module, never typed. */
const PWD = "2026-01-15";
const FIRST = "2026-02-01";
const LAST = "2026-03-01";
const EXPIRES = calculatePWDExpiration(PWD);
// Recruitment began inside the wage determination's validity, so its expiry doesn't cap the filing window.
const WINDOW = calculateFilingWindow({ firstRecruitmentDate: FIRST, lastRecruitmentDate: LAST })!;

const meta = {
  title: "Tools/Diagrams",
  component: DeadlineWindowDiagram,
  parameters: { layout: "padded" },
  tags: ["autodocs"],
  args: {
    pwdDate: PWD,
    pwdExpiration: EXPIRES,
    firstRecruitment: FIRST,
    lastRecruitment: LAST,
    windowOpens: WINDOW.opens,
    windowCloses: WINDOW.closes,
    isPwdLimited: WINDOW.isPwdLimited,
  },
} satisfies Meta<typeof DeadlineWindowDiagram>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Deadlines: Story = {};

export const WhereDenialsFall: Story = {
  render: () => (
    <DenialReach
      label="Denials by employer size"
      unitLabel="employers"
      caption="Sample figures: the share of all decisions each group made, against its share of the denials."
      totalDecided={1000}
      totalDenied={60}
      rows={[
        { label: "Under 50 employees", decided: 300, denied: 30 },
        { label: "50 to 999 employees", decided: 400, denied: 20 },
        { label: "1,000 or more", decided: 300, denied: 10 },
      ]}
    />
  ),
};

export const OneAmongMany: Story = {
  render: () => (
    <FieldPosition
      population={[210, 260, 300, 340, 380, 420, 460, 520, 600]}
      value={380}
      valueLabel="380 days"
      measure="Days to decision, sample employers"
    />
  ),
};
