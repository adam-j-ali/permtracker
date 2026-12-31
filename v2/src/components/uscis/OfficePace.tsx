import { Gauge } from "@/components/data/Gauge";
import { RingFigure } from "@/components/data/RingChart";
import type { Column } from "@/components/numbers/ColumnChart";
import { ColumnChartClient } from "@/components/numbers/ColumnChartClient";
import { IntentLink } from "@/components/ui/intent-link";
import { KeepWhole } from "@/components/ui/keep-whole";
import { formatInt, formatWholeShare } from "@/lib/format";
import { paceWords, yearMove } from "@/lib/officeWait";
import { CARD_TITLE, SECTION_TITLE } from "@/lib/pageTitle";
import { approvedPer100, monthsPhrase, quarterMonths, standing, type OfficePoint, type OfficeRow } from "@/lib/uscisQuarterlyShape";

const BASIS = {
  employment: { approved: "empApproved", pending: "empPending", cases: "employment-based" },
  family: { approved: "famApproved", pending: "famPending", cases: "family-based" },
} as const;

const TONE = { good: "var(--chart-green)", warn: "var(--chart-yellow)", bad: "var(--chart-red)" } as const;

/** A year of quarters back, where the same months stand. */
const YEAR_OF_QUARTERS = 4;

export interface OfficePaceProps {
  group: keyof typeof BASIS;
  /** "Dallas". */
  name: string;
  /** What its peers are called: "field offices" or "centers". */
  peers: string;
  /** Every office of its kind, itself among them. */
  offices: readonly OfficeRow[];
  code: string;
  /** Its own quarters, oldest first. */
  quarters: readonly OfficePoint[];
  /** How many offices USCIS posts a shorter time for, of how many; null where it posts none for this one. */
  posted: { months: number; shorter: number; of: number } | null;
  compareHref: string;
}

/**
 * Whether an office is slow or fast, and which way it's going: where it stands among the others as a half ring, and
 * its approvals by quarter. The comparison is USCIS's own posted time wherever it posts one for the office, else how
 * much of its pile it approved in the newest quarter.
 */
export function OfficePace({ group, name, peers, offices, code, quarters, posted, compareHref }: OfficePaceProps) {
  const { approved, pending, cases } = BASIS[group];
  const share = standing(offices, code, (o) => approvedPer100(o[approved] ?? null, o[pending] ?? null));
  // `rank` 1 approves the largest part of its pile, so every rank above this one's is a quicker office.
  const place = posted ? { quicker: posted.shorter, of: posted.of } : share ? { quicker: share.rank - 1, of: share.of } : null;
  const pace = place ? paceWords(place.quicker, place.of) : null;
  const basis = posted
    ? `By the time USCIS posts for ${cases} cases at each office: ${monthsPhrase(posted.months)} here.`
    : `By how much of its waiting ${cases} pile each office approved in USCIS's newest quarter.`;
  // A short posted time beside a pile that's hardly moving is only half the story, so the other half is said too.
  const slowPile = posted !== null && pace?.tone === "good" && share !== null && paceWords(share.rank - 1, share.of).tone === "bad";

  const drawn = quarters.filter((q) => (q.row[approved] ?? null) !== null);
  const newest = drawn.at(-1);
  const earlier = newest ? quarters.find((q) => q.fy === newest.fy - 1 && q.quarter === newest.quarter) : undefined;
  const move = yearMove(newest?.row[approved], earlier?.row[approved]);
  const direction = !newest ? null : !move ? "Approvals by quarter" : move.dir === "same" ? "About as many approvals as a year ago" : `${formatWholeShare(move.share)} ${move.dir === "up" ? "more" : "fewer"} approvals than a year ago`;
  const columns: Column[] = quarters.map((q) => {
    const value = q.row[approved] ?? null;
    const months = quarterMonths(q.fy, q.quarter);
    return value === null
      ? { key: months, value: 0, gap: true, label: months, tip: `${months}\nUSCIS withheld this count` }
      : { key: months, value, label: months, tip: `${months}\n${formatInt(value)} approved\n${q.row[pending] == null ? "" : `${formatInt(q.row[pending]!)} waiting at the end`}`.trimEnd(), now: q === newest };
  });
  const charted = columns.filter((c) => !c.gap).length >= YEAR_OF_QUARTERS;
  if (!pace && !charted) return null;
  const id = `pace-${group}`;
  return (
    <section id={id} aria-labelledby={`${id}-h`} className="mt-12 scroll-mt-24">
      <h2 id={`${id}-h`} className={SECTION_TITLE}>
        Is {name} slow or fast?
      </h2>{" "}
      <div className="mt-4 grid grid-cols-1 gap-8 [&>*]:min-w-0 md:grid-cols-[17rem_minmax(0,1fr)] lg:gap-12">
        {pace && place ? (
          <div>
            <h3 className={CARD_TITLE}>{pace.title}</h3>{" "}
            <Gauge className="mt-4 max-w-56" share={place.quicker / place.of} color={TONE[pace.tone]} label={`${place.quicker} of ${place.of} ${peers} are quicker than ${name}`}>
              <RingFigure figure={`${place.quicker} of ${place.of}`} words={`${peers} are quicker`} />
            </Gauge>{" "}
            <p className="mt-4 text-base leading-relaxed text-soft">
              <KeepWhole>{`${basis}${slowPile ? ` Lately it's slower, though: ${share.rank - 1} of ${share.of} approved a bigger part of their waiting cases in USCIS's newest quarter.` : ""}`}</KeepWhole>
            </p>{" "}
            <IntentLink href={compareHref} className="link inline-flex min-h-11 items-center font-bold">
              Set {name} beside another office
            </IntentLink>
          </div>
        ) : null}{" "}
        {charted && direction ? (
          <div>
            <h3 className={CARD_TITLE}>{direction}</h3>{" "}
            <ColumnChartClient
              className="mt-4"
              columns={columns}
              tone="green"
              label={`${cases} I-485s ${name} approved in each quarter`}
              unit="approved"
              first={columns[0]!.label}
              last={columns.at(-1)!.label}
              gapKey="Withheld by USCIS"
              height="h-44 sm:h-52"
            />{" "}
            <p className="mt-3 max-w-2xl text-base leading-relaxed text-soft">
              <KeepWhole>
                {`${formatInt(newest!.row[approved]!)} approved in ${quarterMonths(newest!.fy, newest!.quarter)}${earlier && earlier.row[approved] != null ? `, ${formatInt(earlier.row[approved]!)} in the same months a year earlier` : ""}. USCIS's own counts.`}
              </KeepWhole>
            </p>
          </div>
        ) : null}
      </div>
    </section>
  );
}
