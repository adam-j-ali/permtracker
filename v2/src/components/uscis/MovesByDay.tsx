import { ColumnChart } from "@/components/numbers/ColumnChart";
import { KeepWhole } from "@/components/ui/keep-whole";
import { formatInt } from "@/lib/format";
import { MOVE_KINDS, movesDays, movesSentence, type DailyMovesDoc, type MoveKind } from "@/lib/uscisMoves";
import { CASE_STATUS_MARK } from "@/lib/statusTone";
import { SECTION_TITLE } from "@/lib/pageTitle";

export const MOVES_BY_DAY_ID = "each-day";

/** Each kind's fill: the status colours for a decision and a request, calm ones for the steps, bare paper for paperwork. */
const FILL: Record<MoveKind, string> = {
  approved: CASE_STATUS_MARK.good,
  ended: CASE_STATUS_MARK.bad,
  evidence: CASE_STATUS_MARK.wait,
  appointment: "bg-chart-orange",
  card: "bg-chart-sage",
  moved: "bg-chart-blue",
  paper: "bg-card outline outline-1 -outline-offset-1 outline-input",
};

const words = (iso: string) => new Date(`${iso}T12:00:00Z`).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" });

/**
 * Every status change the sample saw on each day, stacked by what it was. Paperwork (a file moved between USCIS's
 * systems, a status reworded) sits on top as an empty box, so the filled part of a column is what USCIS did in cases.
 */
export function MovesByDay({ doc, form, className = "" }: { doc: DailyMovesDoc | null; form: string | null; className?: string }) {
  const days = movesDays(doc, form);
  if (!days) return null;
  const seen = MOVE_KINDS.filter((k) => days.some((d) => d.counts[k.key] > 0));
  const what = form ? `${form} status changes` : "USCIS status changes";
  return (
    <section id={MOVES_BY_DAY_ID} aria-labelledby="moves-title" className={`scroll-mt-24 ${className}`}>
      <h2 id="moves-title" className={SECTION_TITLE}>
        <KeepWhole>{form ? `What USCIS did with ${form}s each day` : "What USCIS did each day"}</KeepWhole>
      </h2>{" "}
      <p className="mt-2 max-w-2xl text-base leading-relaxed">
        <KeepWhole>{movesSentence(days)}</KeepWhole>
      </p>{" "}
      <ul className="mt-4 flex flex-wrap gap-x-5 gap-y-1 text-sm">
        {seen.map((k) => (
          <li key={k.key} className="inline-flex items-center gap-1.5">
            <span aria-hidden="true" className={`size-3 border border-foreground ${FILL[k.key]}`} /> {k.name}{" "}
          </li>
        ))}
      </ul>{" "}
      <ColumnChart
        className="mt-3 max-w-3xl"
        height="h-52 sm:h-64"
        columns={days.map((d) => ({
          key: d.day,
          value: d.total,
          label: words(d.day),
          tip: [words(d.day), ...seen.filter((k) => d.counts[k.key] > 0).map((k) => `${formatInt(d.counts[k.key])} ${k.name.toLowerCase()}`)].join("\n"),
          partial: d.settling,
          parts: seen.map((k) => ({ value: d.counts[k.key], fill: FILL[k.key], label: k.name })),
        }))}
        label={`${what} our sample saw each day, by kind`}
        first={words(days[0]!.day)}
        last={words(days.at(-1)!.day)}
        unit="changes"
        partialKey="Still filling"
      />
    </section>
  );
}
