import type { Meta, StoryObj } from "@storybook/nextjs-vite";

import { BulletinStation, type BulletinLine } from "./BulletinStation";
import { MonthBars } from "./MonthBars";
import { MonthDays } from "./MonthDays";
import { StagePicker, type StageCard } from "./StagePicker";
import type { BoardBar } from "@/lib/boardMonths";

/** The boards' parts a reader switches: the bulletin line for their category and country, the steps as tabs, the
 *  period bars and a filing month opened by its days. Every figure and date is sample data. */
const meta = {
  title: "Board/Pickers",
  component: StagePicker,
  parameters: { layout: "padded" },
  tags: ["autodocs"],
  args: { stages: [] },
} satisfies Meta<typeof StagePicker>;

export default meta;
type Story = StoryObj<typeof meta>;

const STAGES: StageCard[] = [
  {
    key: "pwd",
    name: "Wage request",
    who: "The employer",
    form: "ETA-9141",
    howLong: "Sample figure",
    howLongNote: "Read from the live record on the page",
    what: "DOL sets the prevailing wage for the job.",
    watch: "The day the request is decided.",
    href: "#pwd",
    linkLabel: "The wage request step",
  },
  {
    key: "perm",
    name: "PERM",
    who: "The employer",
    form: "ETA-9089",
    howLong: "Sample figure",
    what: "DOL reviews the labor certification application.",
    watch: "The case's status.",
    href: "#perm",
    linkLabel: "The PERM step",
  },
  {
    key: "i140",
    name: "I-140",
    who: "The employer",
    form: "I-140",
    howLong: "Sample figure",
    what: "USCIS reviews the immigrant petition.",
    watch: "The receipt's status.",
    href: "#i140",
    linkLabel: "The I-140 step",
  },
];

export const Steps: Story = { args: { stages: STAGES } };

export const StepsOpenOnTheSecond: Story = { args: { stages: STAGES, initial: 1 } };

const LINES: BulletinLine[] = [
  {
    category: "EB2",
    country: "worldwide",
    finalAction: "Apr 1, 2024",
    cutoffIso: "2024-04-01",
    datesForFiling: "Jun 1, 2024",
    status: { kind: "advancing", word: "Advancing", detail: "Sample move", tone: "good" },
    shift: { text: "Sample: two weeks on", tone: "good" },
    paceFact: "Sample pace line",
  },
  {
    category: "EB3",
    country: "india",
    finalAction: "Current",
    cutoffIso: null,
    datesForFiling: null,
    status: null,
    shift: null,
    paceFact: null,
  },
];

export const BulletinLineForYou: Story = {
  render: () => <BulletinStation step={5} lines={LINES} bulletinMonth="2026-12" monthLabel="sample" />,
};

const bar = (key: string, label: string, certified: number, waiting: number, previous: number | null): BoardBar => ({
  key,
  label,
  certified,
  denied: Math.round(certified * 0.05),
  withdrawn: Math.round(certified * 0.03),
  decided: certified + Math.round(certified * 0.05) + Math.round(certified * 0.03),
  waiting,
  total: certified + Math.round(certified * 0.08) + waiting,
  current: false,
  front: false,
  href: null,
  previous: previous === null ? null : { label: "The period before", total: previous },
  lastYear: null,
  through: null,
});

const BARS: BoardBar[] = [
  bar("2026-03-01", "Mar 2026", 800, 100, null),
  bar("2026-04-01", "Apr 2026", 760, 180, 900),
  bar("2026-05-01", "May 2026", 690, 300, 940),
  bar("2026-06-01", "Jun 2026", 520, 480, 990),
];

export const PeriodBars: Story = {
  render: () => (
    <MonthBars
      bars={{
        filed: { month: BARS, quarter: BARS.slice(0, 2), fy: BARS.slice(0, 1) },
        decided: { month: BARS, quarter: BARS.slice(0, 2), fy: BARS.slice(0, 1) },
      }}
    />
  ),
};

const day = (date: string, filed: number, waiting: number) => ({ date, filed, waiting, decided: filed - waiting });

export const FilingMonthByDay: Story = {
  render: () => (
    <MonthDays
      nouns="wage requests"
      casesHref="#cases-{month}"
      initial={null}
      frontDay={null}
      months={[
        { key: "2026-05", label: "May 2026", days: [day("2026-05-04", 40, 2), day("2026-05-05", 38, 5), day("2026-05-06", 44, 9)] },
        { key: "2026-06", label: "Jun 2026", days: [day("2026-06-01", 41, 30), day("2026-06-02", 36, 33), day("2026-06-03", 39, 39)] },
      ]}
    />
  ),
};
