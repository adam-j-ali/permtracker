import { BarRows } from "@/components/data/BarRows";
import { Figure, FigureRow } from "@/components/data/FigureRow";
import type { Column } from "@/components/numbers/ColumnChart";
import { ColumnChartClient } from "@/components/numbers/ColumnChartClient";
import { KeepWhole } from "@/components/ui/keep-whole";
import { formatInt } from "@/lib/format";
import { SECTION_TITLE } from "@/lib/pageTitle";
import { afterWords, moreJustBefore, nextWords, spanWords, type UpdateFigures } from "@/lib/updateFigures";
import { longDate, monthDay } from "@convex/lib/months";
import reported from "../../../scripts/data/reported_steps.json";

const STAGE: Record<string, string> = reported.updateStages;

/** The one line that answers: how long to the first, and how long between two. */
function answerLine(f: UpdateFigures): string {
  if (f.first && f.gap) {
    return `Of those who noted updates, half had the first by day ${formatInt(f.first.median)} after filing. Half of the gaps between two were ${formatInt(f.gap.median)} days or less.`;
  }
  return `${formatInt(f.people)} people who shared noted ${formatInt(f.updates)} account updates.`;
}

function Before({ before }: { before: NonNullable<UpdateFigures["before"]> }) {
  const columns: Column[] = before.updates.map((n, at) => {
    const label = spanWords(at, before.updates.length, before.days);
    return { key: label, value: n, label, tip: `${label} an approval\n${formatInt(n)} updates`, top: formatInt(n) };
  });
  return (
    <ColumnChartClient
      columns={columns}
      tone="blue"
      label="Updates in each two weeks before an approval"
      first={columns[0]!.label}
      last={columns.at(-1)!.label}
      unit="updates"
      className="mt-4"
    />
  );
}

/** The next step after an update: how many it followed, how long after and how soon. */
export function NextRows({ next }: { next: UpdateFigures["next"] }) {
  return (
    <BarRows
      label="The next step after an update"
      className="mt-3 max-w-3xl"
      rows={next.map((n) => ({
        key: n.step,
        label: STAGE[n.step] ?? n.step,
        sub: nextWords(n) || undefined,
        value: n.n,
        text: `${formatInt(n.n)} updates`,
        tone: n.step === "approved" ? "green" : "blue",
      }))}
    />
  );
}

/**
 * One group's account update figures, drawn from the hourly summary (src/lib/updateFigures.ts): the answer, two figures,
 * the updates before an approval and what came next; `full` adds the stage they came in and people by day. A part the
 * group is too small for isn't drawn. Pure, so the pickers on /uscis-silent-updates redraw it in the browser.
 */
export function UpdatesView({ figures: f, full = false, heading = "h2" }: { figures: UpdateFigures; full?: boolean; heading?: "h2" | "h3" }) {
  const H = heading;
  const daysShown = full && f.days.some((d) => d.people > 0);
  return (
    <div data-answer>
      <p className="max-w-3xl text-xl font-bold leading-snug">
        <KeepWhole>{answerLine(f)}</KeepWhole>
      </p>{" "}
      {f.first || f.gap || f.untilApproval ? (
        <FigureRow className="mt-4">
          {f.first ? (
            <Figure
              kind="community"
              label="Days from filing to the first"
              value={formatInt(f.first.median)}
              note={`Half took ${formatInt(f.first.p25)} to ${formatInt(f.first.p75)} days. ${formatInt(f.first.n)} people.`}
            />
          ) : null}{" "}
          {f.gap ? (
            <Figure
              kind="community"
              label="Days between two updates"
              value={formatInt(f.gap.median)}
              note={`Half were ${formatInt(f.gap.p25)} to ${formatInt(f.gap.p75)} days. ${formatInt(f.gap.n)} gaps.`}
            />
          ) : null}{" "}
          {f.untilApproval ? (
            <Figure
              kind="community"
              label="Updates before an approval"
              value={formatInt(f.untilApproval.median)}
              note={`Half noted ${formatInt(f.untilApproval.p25)} to ${formatInt(f.untilApproval.p75)}. ${formatInt(f.untilApproval.n)} people approved.`}
            />
          ) : null}
        </FigureRow>
      ) : null}{" "}
      {f.before || f.after ? (
        <section className="mt-8">
          <H className={SECTION_TITLE}>Before an approval</H>{" "}
          {f.before && moreJustBefore(f.before) ? (
            <p className="mt-2 max-w-2xl border-l-4 border-data-info bg-soft-info px-4 py-2 text-base">
              <KeepWhole>{`Updates came more often in the last ${f.before.days} days before an approval.`}</KeepWhole>
            </p>
          ) : null}{" "}
          {f.after ? (
            <p className="mt-2 max-w-2xl border-l-4 border-data-good bg-soft-good px-4 py-2 text-base">
              <KeepWhole>{afterWords(f.after)}</KeepWhole>
            </p>
          ) : null}{" "}
          {f.before ? (
            <>
              <Before before={f.before} />{" "}
              <p className="mt-2 text-sm text-soft">{`Updates in each ${f.before.days} days, over ${formatInt(f.before.people)} people approved. The approval day is left out.`}</p>
            </>
          ) : null}
        </section>
      ) : null}{" "}
      {f.next.length > 0 ? (
        <section className="mt-8">
          <H className={SECTION_TITLE}>What came next</H>{" "}
          <NextRows next={f.next} />
        </section>
      ) : null}{" "}
      {full && f.stages.length > 0 ? (
        <section className="mt-8">
          <H className={SECTION_TITLE}>Stage they came in</H>{" "}
          <BarRows
            label="Updates by the stage of the case"
            className="mt-3 max-w-3xl"
            rows={f.stages.map((s) => ({
              key: s.stage,
              label: STAGE[s.stage] ?? s.stage,
              value: s.updates,
              text: `${formatInt(s.updates)} updates`,
              tone: "blue",
            }))}
          />
        </section>
      ) : null}{" "}
      {daysShown ? (
        <section id="silent-days" className="mt-8 scroll-mt-28">
          <H className={SECTION_TITLE}>Which days people saw updates</H>{" "}
          <ColumnChartClient
            columns={f.days.map((d, i) => ({
              key: d.day,
              value: d.people,
              label: monthDay(d.day) ?? d.day,
              tip: `${monthDay(d.day) ?? d.day}\n${formatInt(d.people)} ${d.people === 1 ? "person" : "people"}`,
              // Today is still filling, so it never reads as a quiet day.
              now: i === f.days.length - 1,
              partial: i === f.days.length - 1,
            }))}
            label="People who noted an update, each day"
            first={monthDay(f.days[0]!.day) ?? f.days[0]!.day}
            last={monthDay(f.days.at(-1)!.day) ?? f.days.at(-1)!.day}
            unit="people"
            tone="blue"
            className="mt-4"
          />
        </section>
      ) : null}{" "}
      <p className="mt-6 max-w-2xl text-sm text-soft">
        <KeepWhole>
          {`${formatInt(f.people)} people and ${formatInt(f.updates)} updates, counted ${longDate(f.asOf)}, from what people posted publicly and shared here. People post more when they have news, so the figures lean that way. Self-reported and unchecked.`}
        </KeepWhole>
      </p>
    </div>
  );
}
