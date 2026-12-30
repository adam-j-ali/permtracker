import { IntentLink } from "@/components/ui/intent-link";

import { KeepWhole, keepWhole } from "@/components/ui/keep-whole";
import { SplitStrip } from "@/components/uscis/NextStatuses";
import { getSampleNext } from "@/lib/db/uscisSample";
import { formatAsOf } from "@/lib/dolFormat";
import { formatDays, formatInt, formatShareOf } from "@/lib/format";
import { softFail } from "@/lib/softRead";
import { CASE_STATUS_MARK } from "@/lib/statusTone";
import { statusPath } from "@/lib/uscis/statusGroups";
import { groupOf, nextAfter, type NextEntry, type NextStatus, type NextStatusesDoc } from "@/lib/uscisNext";
import { SAMPLE_GROUP_TINT } from "@/lib/uscisSample";

/** The key names the commonest next statuses until this share of the cases is left, five at most. */
const LEFT_OVER = 0.12;
const MOST = 5;

/** The statuses a figure's key names, and how many cases went to any other: the unnamed part is never the story. */
export function keyOf(entry: NextEntry): { named: NextStatus[]; rest: number } {
  const named: NextStatus[] = [];
  let rest = entry.moves;
  for (const s of entry.next) {
    if (!s.status || named.length === MOST || rest <= entry.moves * LEFT_OVER) break;
    named.push(s);
    rest -= s.n;
  }
  return { named, rest };
}

/**
 * What came next for the cases that left one USCIS status, for an article: one bar, and its key under it, from the
 * figures the status's own page draws (src/lib/uscisNext.ts).
 *
 *   <StatusNextNow status="Interview Was Scheduled" />
 */
export async function StatusNextNow({ status }: { status: string }) {
  const doc = await getSampleNext().catch(softFail<NextStatusesDoc | null>("StatusNextNow.getSampleNext", null));
  const found = nextAfter(doc, null, status);
  const href = statusPath(status);
  if (!doc || !found) {
    return (
      <p className="my-6 text-base text-muted-foreground">
        {"What came next can't be read right now. It's on "}
        <IntentLink href={href} className="link font-bold">
          {keepWhole(`the page for “${status}”`)}
        </IntentLink>
        .
      </p>
    );
  }
  const { entry } = found;
  const { named, rest } = keyOf(entry);
  return (
    <figure className="not-prose prose-reset my-8 border-2 border-foreground bg-card p-4 sm:p-6" data-source-kind="measured">
      <figcaption className="font-heading text-lg font-bold leading-snug">
        {keepWhole(`What came next after “${entry.status}”`)}
      </figcaption>{" "}
      <SplitStrip entry={entry} />{" "}
      <ol className="mt-4 grid grid-cols-1 gap-2.5">
        {named.map((s) => (
          <li key={s.status} className="flex items-baseline gap-3">
            <span aria-hidden="true" className={`size-3 shrink-0 self-start mt-1.5 border border-foreground ${CASE_STATUS_MARK[SAMPLE_GROUP_TINT[groupOf(s.status) ?? "other"] ?? "flat"]}`} />{" "}
            <b className="w-12 shrink-0 text-base tabular-nums">{formatShareOf(s.n, entry.moves)}</b>{" "}
            <span className="min-w-0 text-base leading-snug">
              <KeepWhole>{s.status}</KeepWhole>
              {s.median === null ? null : (
                <span className="text-muted-foreground">
                  {s.median === 0 ? ", usually the same day" : `, usually about ${formatDays(s.median)} later`}
                </span>
              )}
            </span>
          </li>
        ))}{" "}
        {rest > 0 ? (
          <li className="flex items-baseline gap-3 text-muted-foreground">
            <span aria-hidden="true" className="size-3 shrink-0" />{" "}
            <b className="w-12 shrink-0 text-base tabular-nums">{formatShareOf(rest, entry.moves)}</b>{" "}
            <span className="text-base">Something else</span>
          </li>
        ) : null}
      </ol>{" "}
      <p className="mt-4 text-sm leading-relaxed text-muted-foreground">
        {`${formatInt(entry.moves)} cases, ${formatAsOf(doc.from) ?? doc.from} to ${formatAsOf(doc.as_of) ?? doc.as_of}.`}{" "}
        <IntentLink href={href} className="link relative after:absolute after:inset-x-0 after:-inset-y-3">
          See your form&apos;s own
        </IntentLink>
      </p>
    </figure>
  );
}
