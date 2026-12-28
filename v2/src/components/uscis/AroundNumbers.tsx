import { AROUND_SPAN } from "@/lib/aroundSpan";
import { marginWords, sampleShare } from "@/lib/floors";
import { keepWhole } from "@/components/ui/keep-whole";
import { formatInt } from "@/lib/format";
import { CASE_STATUS_FILL } from "@/lib/statusTone";
import { SAMPLE_GROUP_TINT, SAMPLE_GROUP_WORD } from "@/lib/uscisSample";

/**
 * How the numbers around a receipt stand: a bar in the status colours, one stripe a status as wide as its share, the
 * same counts in a sentence, and the approved share with its margin once enough were checked. Drawn on the public
 * lookup (AroundMap, for any distance and form) and on a saved receipt's card (ReceiptPanel).
 */
export function AroundNumbers({
  counts,
  checked,
  span = AROUND_SPAN,
  form,
}: {
  counts: readonly { grp: string; n: number }[];
  /** The numbers counted: of `form` when one is given. */
  checked: number;
  /** How far each side they were read. */
  span?: number;
  form?: { name: string; ofChecked: number };
}) {
  const approved = sampleShare(counts.find((c) => c.grp === "approved")?.n ?? 0, checked, "numbers");
  const fill = (grp: string) => CASE_STATUS_FILL[SAMPLE_GROUP_TINT[grp] ?? "flat"];
  return (
    <>
      <div aria-hidden="true" className="flex h-8 w-full overflow-hidden border-2 border-foreground bg-card">
        {counts.map((c) => (
          <span key={c.grp} className={`h-full border-r-2 border-card last:border-r-0 ${fill(c.grp)}`} style={{ width: `${(100 * c.n) / checked}%` }} />
        ))}
      </div>{" "}
      <p className="mt-2 text-base leading-relaxed">
        {`Of the ${formatInt(span * 2)} numbers around this one, ${formatInt(span)} on each side, our sample checked ${formatInt(form?.ofChecked ?? checked)}`}
        {form ? keepWhole(`, and ${formatInt(checked)} are ${form.name}s`) : ""}:{" "}
        {counts.map((c, i) => (
          <span key={c.grp}>
            <span className="whitespace-nowrap">
              <span aria-hidden="true" className={`mr-1 inline-block size-3 border border-foreground align-middle ${fill(c.grp)}`} />
              {formatInt(c.n)} {(SAMPLE_GROUP_WORD[c.grp] ?? c.grp).toLowerCase()}
              {i < counts.length - 1 ? "," : ""}
            </span>
            {i < counts.length - 1 ? " " : ""}
          </span>
        ))}
        .{approved.shown ? ` That's ${Math.round(approved.pct)}% approved, ${marginWords(approved.margin)}.` : ""}
      </p>
    </>
  );
}
