import { MovesChart } from "@/components/uscis/MovesChart";
import { KeepWhole } from "@/components/ui/keep-whole";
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
 * The status changes the sample saw on each day, one kind at a time. Paperwork (a file moved between USCIS's systems, a
 * status reworded) is one of the kinds, never mixed into what USCIS did in cases.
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
      <MovesChart
        what={what}
        days={days.map((d) => ({ day: d.day, words: words(d.day), settling: d.settling, counts: d.counts }))}
        kinds={seen.map((k) => ({ key: k.key, name: k.name, fill: FILL[k.key] }))}
      />
    </section>
  );
}
