import { CheckCircleIcon, IdentificationCardIcon, UsersThreeIcon } from "@phosphor-icons/react/ssr";

import { BarRows, type BarRow } from "@/components/data/BarRows";
import { Figure, FigureRow } from "@/components/data/FigureRow";
import { FinePrint } from "@/components/data/FinePrint";
import { FigurePlate } from "@/components/tools/FigurePlate";
import { postNameFromSlug } from "@/lib/consular/postName";
import { formatInt, formatShare, formatDays } from "@/lib/format";
import { averageWords } from "@/lib/reportedSummary";
import { holdReasonLabel, holdVisaLabel, type HoldFigures, type HoldGroup, type VisaHolds } from "@/lib/visaHolds";
import { longDate, monthYear } from "@convex/lib/months";

/**
 * How long a 221(g) lasted, as people report it (scripts/lib_reported_summary.py hold_view). The wait of those approved
 * always sits beside the share of everyone approved, since the first alone leaves out the people still waiting.
 */

const SOURCE = "Posts people wrote about their own visas. Self-reported, never State's figure";
/** Each bar is a share of everyone, drawn out of 100%. */
const shareRows = (f: HoldFigures): BarRow[] => [
  ...f.byDay.map((d) => ({
    key: String(d.day),
    label: `By day ${d.day}`,
    value: d.share,
    text: formatShare(d.share),
    tone: "green" as const,
    tip: `By day ${d.day} after the interview\nAbout ${formatShare(d.share)} approved\nCounts the people still waiting`,
  })),
];

const approvedSpread = (f: HoldFigures) => ({ mean: f.approvedMean, p90: f.approvedP90 });
/** A figure's note, the average and nine in ten after it where enough finished. */
const withAverage = (words: string, s: { mean?: number | null; p90?: number | null }) => [words, averageWords(s)].filter(Boolean).join(": ") + ".";

function groupRow(g: HoldGroup, label: string): BarRow {
  const by60 = g.byDay.find((d) => d.day === 60);
  return {
    key: g.id,
    label,
    sub:
      g.approved === null
        ? `${formatInt(g.people)} people, too few approved so far for a time`
        : [`${formatInt(g.people)} people, ${formatInt(g.approved)} approved${by60 ? `, about ${formatShare(by60.share)} of all of them by day 60` : ""}`, averageWords(approvedSpread(g))].filter(Boolean).join(", "),
    value: g.approvedMedian,
    nullText: "No time yet",
    text: g.approvedMedian === null ? "No time yet" : formatDays(g.approvedMedian),
    tone: "green",
  };
}

/** The three figures at the top of the page. */
export function HoldFigureRow({ holds, className }: { holds: VisaHolds; className?: string }) {
  const last = holds.byDay.at(-1);
  return (
    <FigureRow className={className}>
      <Figure
        kind="community"
        icon={<CheckCircleIcon weight="bold" />}
        label="Interview to approval, for those approved"
        value={holds.approvedMedian === null ? "Not yet" : formatDays(holds.approvedMedian)}
        note={withAverage(`The middle wait of ${formatInt(holds.approved ?? 0)} people whose visa was approved after a 221(g)`, approvedSpread(holds))}
      />{" "}
      {last ? (
        <Figure
          kind="community"
          icon={<UsersThreeIcon weight="bold" />}
          label={`Approved by day ${last.day}, the waiting counted`}
          value={formatShare(last.share)}
          note={`Of ${formatInt(holds.people)} people who reported a 221(g) since ${monthYear(holds.since.slice(0, 7))}.`}
        />
      ) : null}{" "}
      {holds.passport ? (
        <Figure
          kind="community"
          icon={<IdentificationCardIcon weight="bold" />}
          label="Approval to passport back"
          value={formatDays(holds.passport.median)}
          note={withAverage(`The middle wait of ${formatInt(holds.passport.people)} people who gave both days`, holds.passport)}
        />
      ) : null}
    </FigureRow>
  );
}

/** The share approved by each day, then the same by consulate, visa and reason. */
export function HoldTimes({ holds, className }: { holds: VisaHolds; className?: string }) {
  const groups: { title: string; rows: BarRow[]; label: string }[] = [
    { title: "By consulate", label: "Days from the interview to the approval, by consulate", rows: holds.groups.post.map((g) => groupRow(g, postNameFromSlug(g.id))) },
    { title: "By visa", label: "Days from the interview to the approval, by visa", rows: holds.groups.visa.map((g) => groupRow(g, holdVisaLabel(g.id))) },
    { title: "By reason given", label: "Days from the interview to the approval, by the reason given", rows: holds.groups.reason.map((g) => groupRow(g, holdReasonLabel(g.id))) },
  ].filter((g) => g.rows.length > 0);
  // One scale for every group, so 24 days never draws as long as 33.
  const longest = Math.max(1, ...groups.flatMap((g) => g.rows.map((r) => r.value ?? 0)));
  return (
    <div className={className}>
      {holds.byDay.length ? (
        <FigurePlate
          title="How many were approved, day by day"
          subject={`${formatInt(holds.people)} people with a 221(g) since ${monthYear(holds.since.slice(0, 7))}`}
          caption="The share approved by each day after the interview or drop box. Everyone counts, the people still waiting too."
          source={`${SOURCE}.`}
        >
          <BarRows inline rows={shareRows(holds)} max={1} label="Share of people approved by each day after the interview" />
        </FigurePlate>
      ) : null}
      {groups.length ? (
        <FigurePlate
          title="How long the wait was for people approved"
          subject="The middle wait, from the interview to the approval"
          caption={`Each bar is the middle wait of the people approved, with how many reported beside it. A row shows from ${holds.floor} people, and its time from ${holds.floor} approvals.`}
          source={`${SOURCE}.`}
          className="mt-10"
        >
          <div className="grid grid-cols-1 gap-8 md:grid-cols-2 [&>*]:min-w-0">
            {groups.map((g) => (
              <div key={g.title}>
                {" "}
                <p className="font-heading text-lg font-bold">{g.title}</p>{" "}
                <BarRows className="mt-3" rows={g.rows} max={longest} label={g.label} />
              </div>
            ))}
          </div>
        </FigurePlate>
      ) : null}
      <FinePrint summary="How these are counted" className="mt-4">
        <p>
          {`From what people wrote about their own 221(g) in a public group about them, read by fixed rules on ${longDate(holds.asOf)}. We keep days, the visa, the consulate and the reason, never a name or a post. People who wait longer write more, so these waits probably run longer than everyone's. Someone who stops writing counts up to the last day we heard from them.`}
        </p>
      </FinePrint>
    </div>
  );
}
