import { Fragment } from "react";

import { keepWhole } from "@/components/ui/keep-whole";
import type { BlockMove } from "@/lib/db/uscisSample";
import { formatAsOf } from "@/lib/dolFormat";

const int = (n: number) => n.toLocaleString("en-US");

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
 * sample first saw it, or a line saying none were seen yet.
 */
export function SampleMoves({ moves }: { moves: readonly BlockMove[] }) {
  return (
    <section className="mt-10" aria-labelledby="moves-title">
      <h2 id="moves-title" className="font-heading text-2xl font-bold">
        The newest moves the sample saw
      </h2>{" "}
      <p className="mt-2 max-w-2xl text-base text-muted-foreground">
        Each is dated by the day the sample first saw it. USCIS may have made the change a few days before.
      </p>{" "}
      {moves.length ? (
        <ul className="mt-4 max-w-2xl space-y-2 text-base">
          {moves.map((m) => (
            <Fragment key={`${m.on_day}-${m.form}-${m.to_grp}`}>
              <li className="border-l-4 border-border pl-3">
                <span className="font-bold">{formatAsOf(m.on_day)}:</span>{" "}
                {int(m.n)} {keepWhole(m.form ?? "case")}
                {m.n === 1 ? "" : "s"} {MOVED[m.to_grp] ?? "changed status"}
              </li>{" "}
            </Fragment>
          ))}
        </ul>
      ) : (
        <p className="mt-3 max-w-2xl text-base text-muted-foreground">
          No status changes seen here yet. The sample checks the pending cases it drew at random again each week, so moves
          appear as it does.
        </p>
      )}
    </section>
  );
}
