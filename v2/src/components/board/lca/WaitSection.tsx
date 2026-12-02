import { ColumnChart, type Column } from "@/components/numbers/ColumnChart";
import { Tile } from "@/components/numbers/Tile";
import { KeepWhole } from "@/components/ui/keep-whole";
import { formatInt } from "@/lib/format";
import type { LcaWait } from "@/lib/lcaBoard";
import { addBusinessDays } from "@/lib/perm";
import { checkedLabel } from "@/lib/time";
import { longDate, monthDay } from "@convex/lib/months";

/**
 * The H-1B LCA board's wait (/lca-cases#wait): how long the LCAs DOL certified each day of the last four weeks had
 * waited, in DOL working days from filing, the newest day's spread, when an LCA filed today would be certified at that
 * pace, and the limit DOL works to. Our check of DOL's case status, read every morning (src/lib/lcaBoard.ts, lcaWaits).
 * Server component.
 */

const DAYS_SHOWN = 28;
const days = (n: number) => `${n} working ${n === 1 ? "day" : "days"}`;

export interface LcaWaitProps {
  waits: readonly LcaWait[];
  /** The Eastern day the page is read on, for the estimate. */
  today: string;
  /** When our check last read DOL, epoch ms. */
  asOf: number | null;
}

export function LcaWaitSection({ waits, today, asOf }: LcaWaitProps) {
  const shown = waits.slice(-DAYS_SHOWN);
  const newest = shown.at(-1);
  const cols: Column[] = shown.map((w) => ({
    key: w.date,
    value: w.workdays,
    label: longDate(w.date) ?? w.date,
    tip: `Certified ${monthDay(w.date) ?? w.date}\n${formatInt(w.n)} LCAs\nThe middle one filed ${monthDay(w.middle) ?? w.middle}, ${days(w.workdays)} before`,
    now: w === newest,
  }));
  const foot = `DOL working days from filing to certification, weekends and federal holidays left out. Our daily check of DOL's case status${
    asOf !== null ? `, read ${checkedLabel(asOf)}` : ""
  }.`;
  return (
    <section id="wait" aria-labelledby="wait-h" className="mt-12 scroll-mt-24">
      <h2 id="wait-h" className="font-heading text-3xl font-bold leading-tight sm:text-4xl">
        How long LCAs take
      </h2>{" "}
      <p className="mt-2 max-w-3xl text-base leading-relaxed text-soft">
        DOL has seven working days to certify an <KeepWhole>H-1B</KeepWhole> LCA (20 CFR 655.740). This is how long the
        LCAs it certified each morning had waited.
      </p>{" "}
      {newest ? (
        <div className="mt-5 grid grid-cols-1 gap-2 lg:grid-cols-12 [&>*]:min-w-0">
          <Tile
            id="lca-wait"
            className="lg:col-span-7"
            figure={days(newest.workdays)}
            claim={`How long the LCAs DOL certified ${monthDay(newest.date) ?? newest.date} waited`}
            sub={`The middle one of the ${formatInt(newest.n)} was filed ${longDate(newest.middle)}${
              newest.from !== newest.to ? `, and most were filed ${monthDay(newest.from)} to ${monthDay(newest.to)}` : ""
            }.`}
            foot={foot}
          >
            {cols.length > 1 ? (
              <ColumnChart
                columns={cols}
                label="Working days from filing to certification, for the LCAs DOL certified each day"
                first={monthDay(shown[0]!.date) ?? ""}
                last={monthDay(newest.date) ?? ""}
                unit="working days"
              />
            ) : null}
          </Tile>{" "}
          <Tile
            id="lca-when"
            className="lg:col-span-5"
            figure={longDate(addBusinessDays(today, newest.workdays)) ?? ""}
            claim="When an LCA filed today would be certified, at this pace"
            sub={`${days(newest.workdays)} from filing, the wait of the LCAs DOL certified ${monthDay(newest.date) ?? newest.date}, counted on DOL's working days.`}
            foot="An estimate from the pace our check of DOL's case status sees."
          />
        </div>
      ) : (
        <p className="mt-5 text-base">Our check hasn&apos;t read enough certifications to say yet.</p>
      )}
    </section>
  );
}
