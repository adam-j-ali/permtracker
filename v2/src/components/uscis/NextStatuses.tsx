import { FinePrint } from "@/components/data/FinePrint";
import { keepWhole } from "@/components/ui/keep-whole";
import { ListPages } from "@/components/ui/list-pages";
import { formatAsOf } from "@/lib/dolFormat";
import { formatInt, formatDays } from "@/lib/format";
import { CASE_STATUS_MARK } from "@/lib/statusTone";
import { SAMPLE_GROUP_TINT } from "@/lib/uscisSample";
import {
  entriesFor,
  groupOf,
  nextAfter,
  nextSentence,
  nextShare,
  type NextEntry,
  type NextStatusesDoc,
} from "@/lib/uscisNext";
import { FoldCaret } from "@/components/data/Fold";
import { SECTION_TITLE } from "@/lib/pageTitle";

/**
 * What usually comes next after a USCIS status, and how long, from the receipts our sample watched move
 * (src/lib/uscisNext.ts): the answer in one sentence, then each next status with its share, its 95% margin and its
 * median days. A receipt's lookup shows its own status's; /uscis-case-statuses shows each kind's commonest. The
 * figures count only the moves the sample saw in its window, which the line under them says.
 */

/**
 * Which moves the figures count, in words: the window, a one-line credit under the figures. What the window means for
 * a long status is in the method fold.
 */
export function windowLine(doc: NextStatusesDoc): string {
  const from = formatAsOf(doc.from) ?? doc.from;
  const to = formatAsOf(doc.as_of) ?? doc.as_of;
  return `From the moves our sample saw in the ${formatDays(doc.days)} from ${from} to ${to}.`;
}

/** How the figures are counted, folded under them. */
export function NextStatusMethod({ doc, className }: { doc: NextStatusesDoc; className?: string }) {
  return (
    <FinePrint summary="How we count what comes next" className={className}>
      <p>
        {`The figures count the moves our sample saw in its last ${formatDays(doc.days)}. A status that usually lasts longer than that shows only its quicker cases so far.`}
      </p>{" "}
      <p className="mt-2">
        Our sample checks a spread of USCIS receipt numbers on USCIS&apos;s case status page. When a
        case&apos;s status changes, that&apos;s a move from the old status to the new one. Each case counts once for
        each status it leaves, and only moves made in the last {formatInt(doc.window)} days count, so the figures
        follow what USCIS does now.
      </p>{" "}
      <p className="mt-2">
        The days run from the day the old status began to the day the new one did: USCIS&apos;s own date when its
        words give one, otherwise the middle of our two checks either side of the change. A move is timed only when we
        saw its status begin, so a case we first read weeks into a status never passes for a quick one. The median is
        the day by which half of the timed moves had come.
      </p>{" "}
      <p className="mt-2">
        {`Each share has its 95% margin, the range the share of all such cases likely falls in. A form shows once ${formatInt(doc.floor)} of its cases have left the status; until then every form is counted together. A next status too rare to name is counted with any other status.`}
      </p>
    </FinePrint>
  );
}

/** The split as one bar, in the next statuses' own colours; the list under it is its key. */
export function SplitStrip({ entry }: { entry: NextEntry }) {
  return (
    <div aria-hidden="true" className="mt-4 flex h-8 w-full overflow-hidden border-2 border-foreground bg-card">
      {entry.next.map((s) => (
        <span
          key={s.status || "any-other"}
          className={`h-full border-r-2 border-card last:border-r-0 ${CASE_STATUS_MARK[SAMPLE_GROUP_TINT[(s.status && groupOf(s.status)) || "other"] ?? "flat"]}`}
          style={{ width: `${(100 * s.n) / entry.moves}%` }}
        />
      ))}
    </div>
  );
}

/** Each next status: its words, a bar for its share in its status colour, the share and margin, the median, the count. */
export function NextList({ entry, from = 0, to }: { entry: NextEntry; from?: number; to?: number }) {
  return (
    <ol start={from + 1} className="mt-4 grid grid-cols-1 gap-4">
      {entry.next.slice(from, to).map((s) => {
        const { share, low, high } = nextShare(s.n, entry.moves);
        const tint = SAMPLE_GROUP_TINT[(s.status && groupOf(s.status)) || "other"] ?? "flat";
        const width = Math.max(1, Math.round((s.n / entry.moves) * 100));
        return (
          <li key={s.status || "any-other"} className="grid grid-cols-1 gap-1 [&>*]:min-w-0">
            <p className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-0.5">
              <span className="text-base font-bold">{s.status ? keepWhole(s.status) : "Any other status"}</span>{" "}
              <span className="text-base tabular-nums">
                <b>{share}</b>
                {low && high && low !== high ? (
                  <>
                    {" "}
                    <span className="text-sm text-muted-foreground">{`(likely ${low} to ${high})`}</span>
                  </>
                ) : null}
              </span>
            </p>{" "}
            <span aria-hidden="true" className="block h-2.5 w-full border border-border bg-background">
              <span className={`block h-full ${CASE_STATUS_MARK[tint]}`} style={{ width: `${width}%` }} />
            </span>{" "}
            <p className="text-sm text-muted-foreground">
              {`${formatInt(s.n)} of ${formatInt(entry.moves)} cases`}
              {s.median !== null ? `, a median of ${formatDays(s.median)} later, from the ${formatInt(s.timed)} we could time` : ""}{" "}
            </p>
          </li>
        );
      })}
    </ol>
  );
}

/** The next statuses a lookup shows before the rest fold. */
const NEXT_SHOWN = 3;

/** A receipt's lookup: what came next for cases of its form at its status, after the answer and its road. */
export function NextStatusCard({ doc, form, status }: { doc: NextStatusesDoc | null; form: string | null; status: string }) {
  const found = nextAfter(doc, form, status);
  if (!doc || !found) return null;
  const { entry, pooled } = found;
  const sentence = nextSentence(entry, pooled);
  const more = entry.next.length - NEXT_SHOWN;
  return (
    <section aria-labelledby="next-status-title" className="object mt-8 p-5 sm:p-6">
      <h2 id="next-status-title" className={SECTION_TITLE}>
        What usually comes next
      </h2>{" "}
      {sentence ? <p className="mt-2 max-w-2xl text-lg leading-relaxed">{keepWhole(sentence)}</p> : null}{" "}
      {pooled && form ? (
        <p className="mt-2 max-w-2xl text-sm leading-relaxed text-muted-foreground">
          {keepWhole(`Too few ${form} cases have left this status in our sample for figures of their own, so these count every form together.`)}
        </p>
      ) : null}{" "}
      <NextList entry={entry} to={more > 1 ? NEXT_SHOWN : undefined} />{" "}
      {more > 1 ? (
        <details className="group/fold mt-2">
          <summary className="flex min-h-11 cursor-pointer items-center gap-1.5 text-base font-semibold">
            {`${formatInt(more)} less common ones`} <FoldCaret />
          </summary>{" "}
          <NextList entry={entry} from={NEXT_SHOWN} />
        </details>
      ) : null}{" "}
      <p className="mt-4 max-w-2xl text-sm leading-relaxed text-muted-foreground">{windowLine(doc)}</p>{" "}
      <NextStatusMethod doc={doc} className="mt-2" />
    </section>
  );
}

/** One form and status in a line: the next statuses in order, with share, margin and median, and the count. */
function entryLine(e: NextEntry): string {
  const parts = e.next.map((s) => {
    const { share, low, high } = nextShare(s.n, e.moves);
    const margin = low && high && low !== high ? ` (likely ${low} to ${high})` : "";
    const median = s.median !== null ? `, a median of ${formatDays(s.median)}` : "";
    return `${s.status ? `“${s.status}”` : "any other status"} ${share}${margin}${median}`;
  });
  return `${e.form}, after “${e.status}”: ${parts.join("; ")}. From ${formatInt(e.moves)} cases.`;
}

/** The commonest forms and statuses shown in sentences before the rest fold away. */
const LEADS = 3;
/** The most forms and statuses a kind's fold lists, most moves first, so the page stays light; a lookup reads any. */
const FOLD_MAX = 60;

/**
 * One kind of status on /uscis-case-statuses: the next statuses for its commonest forms and statuses in sentences,
 * then every form and status the sample saw move, folded. Nothing when the sample saw none of the kind's statuses move.
 * Its heading names the kind for a screen reader's list of headings, where ten alike would each read the same.
 */
export function StatusKindNext({
  doc,
  kind,
  name,
  titles,
}: {
  doc: NextStatusesDoc | null;
  kind: string;
  /** The kind's name, its section's heading. */
  name: string;
  titles: readonly string[];
}) {
  const entries = entriesFor(doc, titles);
  if (!doc || entries.length === 0) return null;
  const leads = entries.map((e) => nextSentence(e, false)).filter((s): s is string => s !== null).slice(0, LEADS);
  const listId = `${kind}-next`;
  const listed = entries.slice(0, FOLD_MAX);
  return (
    <div className="mt-4">
      <h3 className="font-heading text-lg font-bold">
        What usually comes next<span className="sr-only">{`: ${name}`}</span>
      </h3>{" "}
      {leads.length ? (
        <ul className="mt-2 grid grid-cols-1 gap-2">
          {leads.map((s) => (
            <li key={s} className="max-w-2xl text-base">
              {keepWhole(s)}{" "}
            </li>
          ))}
        </ul>
      ) : null}{" "}
      <p className="mt-2 max-w-2xl text-sm leading-relaxed text-muted-foreground">
        {windowLine(doc)}{" "}
        <a href="#next-method" className="font-bold underline underline-offset-2 hover:text-primary">
          How we count it
        </a>
      </p>{" "}
      <details className="group/fold mt-2">
        <summary className="flex min-h-11 cursor-pointer items-center text-base font-bold gap-1.5">
          {listed.length < entries.length
            ? `The ${formatInt(listed.length)} forms and statuses we saw move most`
            : `Every form and status we saw move (${formatInt(entries.length)})`}
          {" "}
          <FoldCaret />
        </summary>
        <ul id={listId} className="mt-2 grid grid-cols-1 gap-2 [&>*]:min-w-0">
          {listed.map((e) => (
            <li key={`${e.form}-${e.status}`} className="text-sm leading-relaxed">
              {keepWhole(entryLine(e))}{" "}
            </li>
          ))}
        </ul>{" "}
        <ListPages listId={listId} total={listed.length} perPage={20} phonePerPage={10} paramKey={`${kind}-next`} noun="forms and statuses" />
      </details>
    </div>
  );
}
