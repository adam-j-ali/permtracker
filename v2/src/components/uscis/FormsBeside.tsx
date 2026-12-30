import { IntentLink } from "@/components/ui/intent-link";

import { SeriesLines } from "@/components/data/SeriesLines";
import { KeepWhole } from "@/components/ui/keep-whole";
import { daySpan, EVERY_FORM, type FormDecisions } from "@/lib/decisionsOverTime";
import { marginWords } from "@/lib/floors";
import { formatInt } from "@/lib/format";
import { besideFigures, besideMargin, RUN_DAYS, runningShares, type Beside, type BesideCount } from "@/lib/formsBeside";
import { monthSpanWords, type TimeFrame } from "@/lib/timeFrame";
import { COUNTED_CASES } from "@/lib/uscisMonthPace";
import { longDate, monthDay } from "@convex/lib/months";

const nameOf = (form: string) => (form === EVERY_FORM ? "Every form" : form);
/** "I-485 decisions", or every form's together. */
const decisionsOf = (form: string) => (form === EVERY_FORM ? "all decisions" : `${form} decisions`);
const pct = (share: number | null) => (share === null ? "too few" : `${(share * 100).toFixed(1)}%`);

/** One measure for both forms: the figures, each with its bar on one scale. */
function Measure({ word, a, b, text, note }: { word: string; a: number | null; b: number | null; text: (n: number | null) => string; note?: React.ReactNode }) {
  const top = Math.max(a ?? 0, b ?? 0);
  const cell = (n: number | null, fill: string) => (
    <td className="w-[33%] py-3 pl-3 align-top">
      <span className="block font-mono text-lg font-bold tabular-nums">{text(n)}</span>{" "}
      <span aria-hidden="true" className="mt-1 block h-2.5 border border-foreground bg-card">
        <span className={`block h-full ${fill}`} style={{ width: `${top > 0 && n ? (100 * n) / top : 0}%` }} />
      </span>
    </td>
  );
  return (
    <tr className="border-t-2 border-border">
      <th scope="row" className="py-3 text-left align-top text-base font-semibold">
        {word}
        {note}{" "}
      </th>
      {cell(a, "bg-data-info")}
      {cell(b, "bg-data-warn")}
    </tr>
  );
}

function BesideTable({ title, when, names, got, evidence, sampled = false }: { title: string; when: string; names: [string, string]; got: Beside; evidence?: [number | null, number | null] | null; /** A count of the cases we check, so its shares carry a margin. */ sampled?: boolean }) {
  const row = (pick: (c: BesideCount) => number | null): [number | null, number | null] => [pick(got.a), pick(got.b)];
  const [decidedA, decidedB] = row((c) => c.approved + c.denied);
  const [okA, okB] = row((c) => c.approvedShare);
  const [noA, noB] = row((c) => (c.approvedShare === null ? null : 1 - c.approvedShare));
  const count = (n: number | null) => formatInt(n ?? 0);
  const margin = sampled ? besideMargin(got) : null;
  return (
    <div className="border-2 border-border bg-card p-4 sm:p-5">
      <h4 className="text-base font-bold">{title}</h4>{" "}
      <p className="text-sm text-soft">{when}</p>{" "}
      <table className="mt-3 w-full table-fixed border-collapse">
        <thead>
          <tr className="text-left text-base">
            <td className="pb-2" />
            {names.map((n) => (
              <th key={n} scope="col" className="pb-2 pl-3 font-heading font-bold">
                <KeepWhole>{`${n} `}</KeepWhole>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          <Measure word="Decided" a={decidedA} b={decidedB} text={count} />
          <Measure word="Approved" a={okA} b={okB} text={pct} />
          <Measure word="Denied" a={noA} b={noB} text={pct} />
          {evidence ? (
            <Measure
              word="Asked for evidence"
              a={evidence[0]}
              b={evidence[1]}
              text={pct}
              note={
                <span className="block text-sm font-normal text-soft">
                  of cases,{" "}
                  <IntentLink href="/uscis-rfe-rates" className="link">
                    any time
                  </IntentLink>
                </span>
              }
            />
          ) : null}
        </tbody>
      </table>
      {margin ? <p className="mt-2 text-sm text-soft">{`Each approved share is ${marginWords(margin).replace("give or take ", "give or take up to ")}.`}</p> : null}
    </div>
  );
}

/** What a reader's two forms look like together: the figures by each count, one sentence, and both lines day by day. */
export function FormsBeside({ a, b, pick, evidence }: { a: FormDecisions; b: FormDecisions; pick: TimeFrame; evidence?: Readonly<Record<string, number>> }) {
  const got = besideFigures(a, b, pick);
  const names: [string, string] = [nameOf(a.form), nameOf(b.form)];
  if (!got.daily && !got.monthly) return <p className="mt-3 text-base">No count covers both forms over that time. Pick a later one.</p>;
  const ev: [number | null, number | null] | null = evidence && evidence[a.form] !== undefined && evidence[b.form] !== undefined ? [evidence[a.form]!, evidence[b.form]!] : null;
  const main = got.daily ?? got.monthly!;
  const gap = main.a.approvedShare === null || main.b.approvedShare === null ? null : (main.a.approvedShare - main.b.approvedShare) * 100;
  const runs = got.daily && a.days && b.days ? runningShares(a.days, b.days, got.daily.from, got.daily.to) : [];
  return (
    <div>
      {gap === null ? null : (
        <p className="mt-2 text-lg leading-relaxed">
          <KeepWhole>
            {Math.abs(gap) < 0.5
              ? `USCIS approved about the same share of both.`
              : `USCIS approved a larger share of ${decisionsOf(gap > 0 ? a.form : b.form)} than of ${decisionsOf(gap > 0 ? b.form : a.form)}, by ${Math.abs(gap).toFixed(1)} points.`}
          </KeepWhole>
        </p>
      )}{" "}
      <div className="mt-4 grid grid-cols-1 gap-3 [&>*]:min-w-0">
        {got.daily ? <BesideTable title="Our daily count" when={`Decided ${daySpan(got.daily)}, among ${COUNTED_CASES}`} names={names} got={got.daily} evidence={ev} sampled /> : null}{" "}
        {got.monthly ? <BesideTable title="USCIS's own report" when={`Every case, paper included, ${monthSpanWords(got.monthly)}`} names={names} got={got.monthly} evidence={got.daily ? null : ev} /> : null}
      </div>{" "}
      {runs.length > 1 ? (
        <div className="mt-6">
          <h4 className="font-heading text-lg font-bold">{`Approved share, ${RUN_DAYS} days at a time`}</h4>{" "}
          <SeriesLines
            className="mt-3"
            label={`The approved share of ${names[0]} and ${names[1]} decisions, day by day`}
            unit="Percent of decisions approved"
            counts={["percent", "percent"]}
            series={[
              { key: "a", label: names[0], look: "blue" },
              { key: "b", label: names[1], look: "yellow" },
            ]}
            points={runs.map((r) => ({ key: r.day, label: `The ${RUN_DAYS} days to ${longDate(r.day)}`, tick: monthDay(r.day) ?? r.day, values: { a: r.a, b: r.b } }))}
          />
        </div>
      ) : null}
    </div>
  );
}
