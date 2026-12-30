import { SLICE_MAX, type ParsedSlice } from "@convex/lib/receiptSlices";
import { IntentLink } from "@/components/ui/intent-link";
import { formatInt } from "@/lib/format";
import { cn } from "@/lib/utils";
import { SECTION_TITLE } from "@/lib/pageTitle";

/**
 * A block's or a receipt range's steps (convex/lib/receiptSlices.ts): the ten ranges one character narrower, each a
 * tenth of its numbers, and the range one character wider, ten times as many. With `cases` (what the page counted in
 * each narrower range), only those holding a case are links and the rest are counted in a line. A range inside a block
 * asks search engines neither to index it nor to follow its links (its page's robots), so crawlers stop one step inside
 * a block. A 12-character range's narrower step is its own list of numbers.
 */
export function SliceSteps({
  slice,
  cases,
  walked = [],
}: {
  slice: ParsedSlice;
  cases?: Readonly<Record<string, number>>;
  /** The narrower ranges that are blocks checked in full, marked so. */
  walked?: readonly string[];
}) {
  const shown = cases ? slice.narrower.filter((p) => (cases[p] ?? 0) > 0) : slice.narrower;
  const empty = slice.narrower.length - shown.length;
  const done = new Set(walked);
  const last = slice.prefix.length >= SLICE_MAX;
  return (
    <section className="mt-10" aria-labelledby="steps-title">
      <h2 id="steps-title" className={SECTION_TITLE}>
        Narrower and wider
      </h2>{" "}
      <p className="mt-2 max-w-2xl text-base leading-relaxed">
        {last
          ? `These are the last ${formatInt(slice.size)} numbers before a single receipt.`
          : `Each range below holds a tenth of the ${formatInt(slice.size)} numbers that start ${slice.prefix}.`}{" "}
        {slice.wider ? (
          <>
            The{" "}
            <IntentLink href={`/uscis-receipt-blocks/${slice.wider}`} className="link font-mono">
              {slice.wider}
            </IntentLink>{" "}
            range holds ten times as many.
          </>
        ) : (
          <>
            Wider than this is{" "}
            <IntentLink href="/uscis-receipt-blocks" className="link">
              the list of every receipt block
            </IntentLink>
            .
          </>
        )}
      </p>{" "}
      {shown.length ? (
        // Two to a line on a phone while a row is only its name; one with its counts keeps the whole line.
        <ul className={cn("mt-4 grid gap-2 sm:grid-cols-2 lg:grid-cols-5 [&>*]:min-w-0", cases || done.size ? "grid-cols-1" : "grid-cols-2")} aria-label={`The ranges inside ${slice.prefix}`}>
          {shown.map((p) => {
            const n = cases?.[p];
            const meta = [n !== undefined ? `${formatInt(n)} ${n === 1 ? "case" : "cases"}` : "", done.has(p) ? "checked in full" : ""]
              .filter(Boolean)
              .join(", ");
            return (
              <li key={p}>
                {" "}
                <IntentLink href={`/uscis-receipt-blocks/${p}`} className="blk-row">
                  <span className="blk-id">{p}</span>{" "}
                  {meta ? <span className="blk-meta">{meta}</span> : null}
                </IntentLink>
              </li>
            );
          })}
        </ul>
      ) : null}{" "}
      {cases && empty ? (
        <p className="mt-3 text-base text-muted-foreground">
          {shown.length
            ? `The other ${empty} ${empty === 1 ? "range holds" : "ranges hold"} no case we've checked.`
            : "None of the narrower ranges holds a case we've checked."}
        </p>
      ) : null}{" "}
      {last ? (
        <p className="mt-4 text-base">
          <IntentLink href={`/uscis-receipt-blocks/${slice.prefix}/numbers`} className="link inline-flex min-h-11 items-center"><span>See each number checked that starts {slice.prefix}</span></IntentLink>
        </p>
      ) : null}
    </section>
  );
}
