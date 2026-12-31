import { formatShareOf } from "@convex/lib/format";
import { longDate } from "@convex/lib/months";

import type { BlendedRfiFunnel, RfiFunnel } from "@/lib/db/rfi";
import { MoreText } from "@/components/data/MoreText";
import type { MoveRow } from "@/lib/stageMoves";
import { MoveBar, MoveKey } from "./StepByStep";

/**
 * How the cases that went through an RFI ended: one bar of the decided ones, in the site's status colours, with each
 * ending's share and count under it.
 *
 * ONE BAR, ONE DENOMINATOR. The share certified is of the RFIs DOL has decided, and the ones still open are said in the
 * sentence under the bar with the share of every RFI issued, because the first share alone is the reassuring one.
 */
export function RfiOutcomes({ funnel }: { funnel: RfiFunnel | BlendedRfiFunnel }) {
  const { everIssued, resolved, certified, denied, withdrawn, stillOpen } = funnel;
  if (resolved <= 0) return null;
  const rows: MoveRow[] = [
    { to: "CERTIFIED", label: "Certified", n: certified, tone: "good" as const },
    { to: "DENIED", label: "Denied", n: denied, tone: "bad" as const },
    { to: "WITHDRAWN", label: "Withdrawn", n: withdrawn, tone: "withdrawn" as const },
  ]
    .filter((r) => r.n > 0)
    .map((r) => ({ ...r, share: r.n / resolved }));
  return (
    <div>
      <p className="text-base font-semibold" data-answer="">
        {`${formatShareOf(certified, resolved)} of the RFIs that reached a decision were certified.`}
      </p>{" "}
      <div className="mt-3 max-w-3xl">
        <MoveBar rows={rows} label={`How the ${resolved.toLocaleString("en-US")} decided RFIs ended`} />
        <MoveKey rows={rows} />
      </div>{" "}
      <p className="mt-3 max-w-3xl text-base leading-relaxed text-soft">
        {`The bar is the ${resolved.toLocaleString("en-US")} decided. Another ${stillOpen.toLocaleString("en-US")} have no decision yet, so certified cases are ${formatShareOf(certified, everIssued)} of all ${everIssued.toLocaleString("en-US")} RFIs issued.`}
      </p>{" "}
      <Provenance funnel={funnel} />
    </div>
  );
}

/**
 * Where the blended figure's two halves came from, and how much each weighs.
 *
 * THIS IS THE PRICE OF BLENDING. The counts above pool a frozen third-party
 * aggregate with everything we have observed since, and a pooled number that
 * a reader cannot take apart is a number they have to take on trust. So both
 * denominators are printed, with our share of the total, and the sentence
 * says plainly which half is ours.
 *
 * Renders nothing until our half is non-empty. On day one the blend IS the
 * base, and a "blended from two sources" line over a figure that is entirely
 * one source would be its own small untruth.
 */
function Provenance({ funnel }: { funnel: RfiFunnel | BlendedRfiFunnel }) {
  if (!("observed" in funnel)) return null;
  const { base, observed, observedShare } = funnel;
  // FIRE ON EITHER HALF, NOT JUST RESOLUTIONS. Gating only on
  // `observed.resolved` was wrong the moment we watched our first RFI be
  // ISSUED: `everyIssued` was already pooled (3,214 against a base of 3,213)
  // while the page still read as a single-source figure. A blended number
  // with no disclosure is the exact thing this component exists to prevent,
  // and the gap would have lasted however long it took that first RFI to
  // resolve - a month or more.
  if (observed.newIssued <= 0 && observed.resolved <= 0) return null;
  const since = observed.from ? ` since ${longDate(observed.from) ?? observed.from}` : "";
  return (
    <MoreText gist={"Two sources counted together: a frozen third-party tally, plus RFIs we watched ourselves."} className="mt-4">
      <p className="border-t-2 border-border pt-3 text-sm leading-relaxed text-muted-foreground">
        <b className="font-bold text-foreground">Two periods, counted together.</b>{" "}
        {base.everIssued.toLocaleString()} RFIs, {base.resolved.toLocaleString()}{" "}
        of them resolved, come from a third-party aggregate frozen at{" "}
        {fmtDay(base.observedAt)}. On top of that we&apos;ve watched{" "}
        {observed.newIssued.toLocaleString()} more be issued and{" "}
        {observed.resolved.toLocaleString()} resolve ourselves{since}.{" "}
        {observed.resolved > 0
          // NOT "grows every day": our own resolutions are a tiny share
          // against the frozen base, and an RFI takes months to resolve, so
          // this share moves slowly.
          ? `Our own observations are ${observedShare.toFixed(1)}% of the resolved total. An RFI takes months to resolve, so that share moves slowly.`
          : "None of ours have resolved yet, so the percentage above is still entirely theirs."}{" "}
        The two windows don&apos;t overlap: the frozen half is never re-read, so no
        case is counted twice.
      </p>
    </MoreText>
  );
}

function fmtDay(ms: number): string {
  if (!ms) return "an earlier date";
  return new Date(ms).toLocaleDateString("en-US", {
    year: "numeric", month: "short", day: "numeric", timeZone: "UTC",
  });
}
