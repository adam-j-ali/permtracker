import { Fragment } from "react";

import { keepWhole } from "@/components/ui/keep-whole";
import type { BlockMove } from "@/lib/db/uscisSample";
import { formatAsOf } from "@/lib/dolFormat";
import { formatInt } from "@/lib/format";
import { SECTION_TITLE } from "@/lib/pageTitle";

/** What a block's cases changed to, after their count and form ("12 I-485s approved"). */
const MOVED: Record<string, string> = {
  approved: "approved",
  denied: "denied",
  withdrawn: "withdrawn",
  closed: "closed",
  revoked: "revoked",
  rfe: "sent an evidence request",
  waiting: "moved to a waiting step",
  rejected: "rejected as filed",
  decided: "decided",
  other: "changed status",
};

/**
 * The newest status changes the sample saw in a block or a receipt range (getBlockMoves), each dated by the day the
 * sample first saw it. With none seen there is nothing to show.
 */
export function SampleMoves({ moves }: { moves: readonly BlockMove[] }) {
  if (moves.length === 0) return null;
  return (
    <section className="mt-10" aria-labelledby="moves-title">
      <h2 id="moves-title" className={SECTION_TITLE}>
        The newest moves the sample saw
      </h2>{" "}
      <p className="mt-2 max-w-2xl text-base text-muted-foreground">
        Each is dated by the day the sample first saw it. USCIS may have made the change a few days before.
      </p>{" "}
      <ul className="mt-4 max-w-2xl space-y-2 text-base">
        {moves.map((m) => (
          <Fragment key={`${m.on_day}-${m.form}-${m.to_grp}`}>
            <li className="border-l-4 border-border pl-3">
              <span className="font-bold">{formatAsOf(m.on_day)}:</span>{" "}
              {formatInt(m.n)} {keepWhole(m.form ?? "case")}
              {m.n === 1 ? "" : "s"} {MOVED[m.to_grp] ?? "changed status"}
            </li>{" "}
          </Fragment>
        ))}
      </ul>
    </section>
  );
}
