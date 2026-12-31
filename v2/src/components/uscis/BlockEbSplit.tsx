import { IntentLink } from "@/components/ui/intent-link";

import { FinePrint } from "@/components/data/FinePrint";
import { RingChart, RingFigure } from "@/components/data/RingChart";
import { KeepWhole, keepWhole } from "@/components/ui/keep-whole";
import { formatInt } from "@/lib/format";
import { ebSplitShown, pct, type EbSplit } from "@/lib/uscisEbSplit";
import { SECTION_TITLE } from "@/lib/pageTitle";

const PARTS = [
  { key: "approved", word: "Approved", color: "var(--chart-green)" },
  { key: "waiting", word: "Waiting", color: "var(--chart-yellow)" },
  { key: "closed", word: "Denied or closed", color: "var(--chart-red)" },
] as const;

/**
 * A block's employment-based I-485s apart from the rest (plan N27 L), under its forms table: the I-485s filed with an
 * I-485J, as a ring in the status colours with each share's range, inferred from the receipt numbers and said so.
 * Where the numbers don't settle it (or the block has no I-485J), the page says the status page never gives a basis
 * and points to USCIS's own employment-based and family figures by office.
 */
export function BlockEbSplit({
  block,
  split,
  allApproved,
}: {
  block: string;
  split: EbSplit | null;
  /** Every I-485 in the block, approved, for the comparison line (the forms table's share). */
  allApproved: number | null;
}) {
  const officeLink = (
    <IntentLink href="/i485-by-field-office" className="link font-bold">
      {"USCIS's own figures by field office"}
    </IntentLink>
  );
  if (!ebSplitShown(split)) {
    return (
      <section className="mt-10 max-w-3xl" aria-labelledby="eb-title">
        <h2 id="eb-title" className={SECTION_TITLE}>
          <KeepWhole>{"Employment-based I-485s"}</KeepWhole>
        </h2>{" "}
        <p className="mt-3 text-base leading-relaxed">
          {"USCIS's status page doesn't say whether an "}
          {keepWhole("I-485")}
          {" is employment-based or family-based, and in this block the receipt numbers don't settle it. "}
          {officeLink}
          {" split the two, quarter by quarter."}
        </p>
      </section>
    );
  }
  return (
    <section className="mt-10" aria-labelledby="eb-title">
      <h2 id="eb-title" className={SECTION_TITLE}>
        <KeepWhole>{`Employment-based I-485s in ${block}`}</KeepWhole>
      </h2>{" "}
      <div className="mt-4 max-w-3xl border-2 border-border bg-tint p-4 sm:p-5">
        <RingChart
          label={`Employment-based I-485s in ${block}, by outcome`}
          say={pct}
          className="mt-4"
          parts={PARTS.map((p) => {
            const { share, low, high } = split[p.key];
            return {
              key: p.key,
              label: p.word,
              value: share,
              color: p.color,
              note: `likely ${pct(low)} to ${pct(high)}`,
              tip: `${p.word}\n${pct(share)}\nLikely ${pct(low)} to ${pct(high)}`,
            };
          })}
        >
          <RingFigure figure={pct(split.approved.share)} words="approved" />
        </RingChart>{" "}
        <p className="mt-3 text-sm leading-relaxed">
          {`From the ${formatInt(split.paired)} of the block's ${formatInt(split.filedWithJ)} `}
          {keepWhole("I-485J")}
          {" filings that sit right after their own "}
          {keepWhole("I-485")}
          {allApproved !== null ? ". Every " : "."}
          {allApproved !== null ? keepWhole("I-485") : null}
          {allApproved !== null ? ` in ${block}: ${pct(allApproved)} approved.` : null}
        </p>
      </div>{" "}
      {/* How the split is inferred sits under the box, folded; the box's own line says what it counts. */}
      <FinePrint summary="How this is worked out" className="mt-3">
        <p>
          {"An employment-based case with a job offer files Supplement J, the "}
          {keepWhole("I-485J")}
          {", and forms filed together often take receipt numbers in a row: the "}
          {keepWhole("I-485")}
          {" two numbers before an "}
          {keepWhole("I-485J")}
          {
            " is that applicant's own far more often than chance. So this is an estimate for the block, never for one case, with the coincidences taken out. A spouse's or child's "
          }
          {keepWhole("I-485")}
          {", and national interest waiver and "}
          {keepWhole("EB-1A")}
          {" cases, file no "}
          {keepWhole("I-485J")}
          {" and count with the rest. "}
          {officeLink}
          {" split employment-based and family cases too."}
        </p>
      </FinePrint>
    </section>
  );
}
