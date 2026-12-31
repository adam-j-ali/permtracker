import { IntentLink } from "@/components/ui/intent-link";
import type { ReactNode } from "react";
import { FoldedFigures } from "@/components/ui/phone-table";
import { BarRows, type BarRow } from "@/components/data/BarRows";
import { FinePrint } from "@/components/data/FinePrint";
import { PageSection } from "@/components/data/PageSection";
import { ScrollBox } from "@/components/ui/scroll-box";
import { formatInt, formatShare } from "@/lib/format";
import { PREMIUM_LABELS, evidenceShare } from "@/lib/reportedI140";
import type { I140Summary, SideFigure, StepFigure } from "@/lib/reportedSummary";
import { StepFigures, WaitingSteps, type AgencyMark } from "./StepFigures";
import { waitingLine } from "@/lib/stepStages";
import { KeepWhole } from "@/components/ui/keep-whole";
import { PhonePart } from "@/components/ui/phone-part";
import { shortDate } from "@convex/lib/months";
import { shareTimelineHref } from "@convex/lib/timelineShareRoads";

/**
 * The I-140s people reported themselves, beside USCIS's own figures on the I-140 page: each step's days (the shared
 * step cards), then the median days to a decision as bars grouped by premium processing, then each kind that has a median with its
 * counts, and the rest folded by name. Every figure is the hourly build's (scripts/lib_reported_summary.py), over the decisions of the last 6
 * months, or 12 when 6 hold too few, from every source. Unchecked and self-selected, so the section says so first.
 */

const TH = "py-1.5 pr-3 text-left font-bold";
const TD = "whitespace-nowrap py-1.5 pr-3 tabular-nums";
const VISASTATS = "https://trackers.visastats.org";

const GROUPS = ["with filing", "after filing", "none"] as const;
const categoryWords = (category: string) => (category === "EB-3 EW" ? "EB-3 other workers" : category);
const rowLabel = (category: string, premium: keyof typeof PREMIUM_LABELS) => `${categoryWords(category)}, ${PREMIUM_LABELS[premium].toLowerCase()}`;
const pct = (v: number | null) => (v === null ? "Too few" : formatShare(v));
/** The evidence share in a table's cell, with how many it's counted over. */
const ofAsked = (f: I140Summary) => (f.rfeShare === null || !f.rfeOf ? pct(f.rfeShare) : `${pct(f.rfeShare)} of ${formatInt(f.rfeOf)}`);

/** A kind with no median, in its fold: how many were reported, and any share it does have. */
const thinWords = (f: I140Summary) =>
  [
    `${formatInt(f.reported)} reported`,
    f.approvedShare === null ? null : `${formatShare(f.approvedShare)} approved`,
    evidenceShare(f),
  ]
    .filter(Boolean)
    .join(", ");

export function ReportedI140({
  figures,
  steps,
  marks,
  share = true,
  soon,
  rows,
  nameThin = false,
  foldOnPhone = false,
  records,
}: {
  /** Shuts the table and the newest reports on a computer: the day the table counts to, and the rows' closed line. */
  records?: { asOf: string; rowsLine?: string };
  /** On a phone the section is shut under its title until asked for. */
  foldOnPhone?: boolean;
  figures: readonly I140Summary[];
  /** The I-140's steps, then the figures beside them (FORM_SIDE), where the page has them. */
  steps: readonly (StepFigure | SideFigure)[];
  /** The other sources' figures for the same spans (src/lib/db/stepMarks.ts). */
  marks?: readonly AgencyMark[];
  /** A link to add one's own dates; false where the page carries the form itself (the form pages, the timelines page). */
  share?: boolean;
  /** "How soon?" for any step over any time (HowSoon), first in the section. */
  soon?: { title: string; body: ReactNode };
  /** The newest reports themselves, last in the section (ReportedStepRows). */
  rows?: ReactNode;
  /** Name each step with too few reports, with its count (the form pages). */
  nameThin?: boolean;
}) {
  if (figures.length === 0 && steps.length === 0) return null;
  const thin = steps.filter((s) => s.median === null);
  const reported = figures.reduce((n, f) => n + f.reported, 0);
  const decided = figures.reduce((n, f) => n + f.decided, 0);
  const wide = figures.some((f) => f.decided > 0 && f.windowDays > 200);
  const timed = figures.filter((f) => f.medianDays !== null);
  const untimed = figures.filter((f) => f.medianDays === null);
  const longest = Math.max(1, ...GROUPS.flatMap((g) => timed.filter((f) => f.premium === g).map((f) => f.medianDays!)));
  // The three kinds a reader can act on, each with its categories; the two where premium wasn't fully said stay in the table.
  const groups = GROUPS.flatMap((premium) => {
    const bars: BarRow[] = timed
      .filter((f) => f.premium === premium)
      .map((f) => ({
        key: `${f.category}-${f.premium}`,
        label: categoryWords(f.category),
        // A share too thin to print is left out: "too few got an RFE" reads as a claim that few did.
        sub: [
          `${formatInt(f.decided)} decided`,
          f.approvedShare === null ? null : `${formatShare(f.approvedShare)} approved`,
          evidenceShare(f),
        ]
          .filter(Boolean)
          .join(", "),
        value: f.medianDays,
        text: `${formatInt(f.medianDays!)} days`,
        tone: "blue",
      }));
    return bars.length ? [{ premium, bars }] : [];
  });
  // The category with the most decisions among those timed both ways, so the sentence compares like with like.
  const pair = timed
    .filter((f) => f.premium === "with filing")
    .flatMap((w) => {
      const none = timed.find((f) => f.premium === "none" && f.category === w.category);
      return none ? [{ with: w, none }] : [];
    })
    .sort((x, y) => y.with.decided + y.none.decided - (x.with.decided + x.none.decided))[0];

  const table = (
      <ScrollBox cue label="Each category and kind of premium processing with a median" className="mt-6">
        <table className="w-full sm:min-w-[820px] border-collapse text-left text-base">
          <caption className="sr-only">
            <KeepWhole>
              {"I-140s people reported, by category and premium processing: how many, how many decided, the share " +
                "approved, the median and average days to a decision, the days 9 in 10 were decided within, and the share that got an RFE or a notice of intent to " +
                "deny"}
            </KeepWhole>
          </caption>
          <thead>
            <tr className="border-b-2 border-border text-sm text-muted-foreground">
              <th scope="col" className={TH}>Category and premium{" "}</th>
              <th scope="col" className={TH}>Reported{" "}</th>
              <th scope="col" className={`${TH} max-sm:hidden`}>Decided lately{" "}</th>
              <th scope="col" className={`${TH} max-sm:hidden`}>Approved{" "}</th>
              <th scope="col" className={TH}>Median days{" "}</th>
              <th scope="col" className={`${TH} max-sm:hidden`}>Average days{" "}</th>
              <th scope="col" className={`${TH} max-sm:hidden`}>9 in 10 within{" "}</th>
              <th scope="col" className={`${TH} max-sm:hidden`}>Got an RFE or a NOID{" "}</th>
            </tr>
          </thead>
          <tbody>
            {timed.map((f) => (
              <tr key={`${f.category}-${f.premium}`} className="border-b border-border max-sm:[&>td]:align-top">
                <th scope="row" className="py-1.5 pr-3 text-left font-semibold max-sm:align-top min-[360px]:max-sm:w-1/2">
                  {rowLabel(f.category, f.premium)}{" "}
                  <FoldedFigures across
                    wrap
                    className="font-normal"
                    items={[
                      { key: "decided", label: "Decided lately", value: formatInt(f.decided) },
                      { key: "approved", label: "Approved", value: pct(f.approvedShare) },
                      { key: "mean", label: "Average days", value: typeof f.meanDays === "number" ? formatInt(f.meanDays) : "Too few" },
                      { key: "p90", label: "9 in 10 within", value: typeof f.p90Days === "number" ? `${formatInt(f.p90Days)} days` : "Too few" },
                      { key: "rfe", label: "Got an RFE or a NOID", value: ofAsked(f) },
                    ]}
                  />
                </th>
                <td className={TD}>{formatInt(f.reported)}{" "}</td>
                <td className={`${TD} max-sm:hidden`}>{formatInt(f.decided)}{" "}</td>
                <td className={`${TD} max-sm:hidden`}>{pct(f.approvedShare)}{" "}</td>
                <td className={TD}>{formatInt(f.medianDays!)}{" "}</td>
                <td className={`${TD} max-sm:hidden`}>{typeof f.meanDays === "number" ? formatInt(f.meanDays) : "Too few"}{" "}</td>
                <td className={`${TD} max-sm:hidden`}>{typeof f.p90Days === "number" ? `${formatInt(f.p90Days)} days` : "Too few"}{" "}</td>
                <td className={`${TD} max-sm:hidden`}>{ofAsked(f)}{" "}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </ScrollBox>
  );

  return (
    <PageSection
      id="reported"
      title="What people reported about their own I-140s"
      foldOnPhone={foldOnPhone}
      foldLine={`${formatInt(decided)} of the ${formatInt(reported)} I-140s people reported were decided lately.`}
      lede={`${formatInt(reported)} I-140s people reported themselves, ${formatInt(decided)} of them decided in the last ${wide ? "6 to 12" : "6"} months. Older decisions are left out of every figure, so past years don't outvote this one.`}
    >
      {soon ? (
        <div id="how-soon" className="mb-8 scroll-mt-24">
          <h3 className="mb-4 font-heading text-xl font-bold sm:text-2xl">{soon.title}</h3>{" "}
          {soon.body}
        </div>
      ) : null}{" "}
      {steps.length ? <StepFigures steps={steps} marks={marks} className="mb-6" /> : null}{" "}
      {nameThin && thin.length ? (
        <div className="mb-6">
          <WaitingSteps steps={thin} open={thin.length === steps.length} summary={waitingLine(thin.length, thin.length < steps.length)} />
        </div>
      ) : null}{" "}
      {/* That nothing is checked changes how every figure reads, so it stays open; the sources and thresholds fold below. */}
      <p className="max-w-3xl text-base leading-relaxed text-muted-foreground">
        Nothing here is checked, and people with a fast approval or a denial are likelier to report one.
      </p>{" "}
      {pair ? (
        <p className="mt-4 max-w-3xl text-lg font-semibold leading-relaxed">
          {`For ${categoryWords(pair.with.category)}, half were decided within ${formatInt(pair.with.medianDays!)} days with premium from filing, and within ${formatInt(pair.none.medianDays!)} days without it.`}
        </p>
      ) : null}{" "}
      {groups.length > 0 ? (
        <div className="object mt-4 space-y-6 p-4 sm:p-5">
          {groups.map((g) => (
            <div key={g.premium}>
              <h3 className="mb-3 font-heading text-lg font-bold">{PREMIUM_LABELS[g.premium]}</h3>{" "}
              <BarRows rows={g.bars} max={longest} label={`${PREMIUM_LABELS[g.premium]}: median days from filing to a decision, by category`} />
            </div>
          ))}
        </div>
      ) : null}{" "}
      {timed.length > 0 ? (
        records ? (
          <PhonePart
            shutOn="wide"
            title="By category and premium processing"
            line={`${formatInt(timed.length)} ${timed.length === 1 ? "kind" : "kinds"} with a median, from ${formatInt(timed.reduce((n, f) => n + f.reported, 0))} reports, as of ${shortDate(records.asOf)}.`}
          >
            {table}
          </PhonePart>
        ) : (
          table
        )
      ) : null}{" "}
      {untimed.length > 0 ? (
        <FinePrint
          summary={`${formatInt(untimed.length)} ${timed.length > 0 ? "more " : ""}${untimed.length === 1 ? "kind" : "kinds"} with too few reports for a figure`}
          className="mt-4"
        >
          <ul className="space-y-1">
            {untimed.map((f) => (
              <li key={`${f.category}-${f.premium}`}>
                <KeepWhole>{`${rowLabel(f.category, f.premium)}: ${thinWords(f)}`}</KeepWhole>{" "}
              </li>
            ))}
          </ul>
        </FinePrint>
      ) : null}{" "}
      <FinePrint summary="Where these come from, and how they're counted" className="mt-4">
        <p>
          A figure needs 5 cases behind it. They come from{" "}
          <a href={VISASTATS} target="_blank" rel="noopener noreferrer" className="link">
            VisaStats&apos; community tracker
          </a>
          {`, what people posted publicly and the timelines shared here, each case counted once. Premium added later is counted from the filing day too, so its bar includes the wait before premium was asked for.`}
        </p>
      </FinePrint>{" "}
      {rows && records?.rowsLine ? (
        <PhonePart shutOn="wide" title="The newest reports, case by case" line={records.rowsLine}>
          {/* The closed title names the part on a computer, so the list's own heading is for a phone. */}
          <div className="sm:[&>div]:mt-4 sm:[&>div>h3]:sr-only">{rows}</div>
        </PhonePart>
      ) : (
        rows
      )}{" "}
      {share ? (
        <p className="mt-4 text-base">
          <IntentLink href={shareTimelineHref({ basis: "employment", route: null })} className="link inline-flex min-h-11 items-center font-bold">
            <KeepWhole>{"Add your own I-140 dates"}</KeepWhole>
          </IntentLink>
        </p>
      ) : null}
    </PageSection>
  );
}
