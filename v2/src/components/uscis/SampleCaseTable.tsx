import { keepWhole } from "@/components/ui/keep-whole";
import { PhoneFold } from "@/components/ui/phone-fold";
import { ListedReceipt } from "@/components/uscis/YourReceipt";
import { ScrollBox } from "@/components/ui/scroll-box";
import { ServerSortChoices, ServerSortHead } from "@/components/ui/server-sort-head";
import { BLOCK_NUMBER_COLUMNS } from "@/lib/blockNumbers";
import type { SampleCaseRow } from "@/lib/db/uscisSample";
import { formatAsOf } from "@/lib/dolFormat";
import { CASE_STATUS_FILL } from "@/lib/statusTone";
import { SAMPLE_GROUP_TINT, SAMPLE_GROUP_WORD } from "@/lib/uscisSample";

/** The cards a phone shows before the fold. */
const PHONE_FIRST = 6;

// The row holding the reader's number, however it was marked, drawn in ink with its quiet lines in the paper colour.
const OWN_ROW = "group/row has-[[data-yours]]:bg-foreground has-[[data-yours]]:text-background";
const QUIET = "text-muted-foreground group-has-[[data-yours]]/row:text-background";

/**
 * Receipt numbers the sample checked, one row each: the number, its form, the last status the sample saw (the group in
 * words beside its colour, then USCIS's own words), the day the sample first saw that status and the day it last
 * checked. The reader's own row (named in `mark`, or the number just looked up: ListedReceipt) is drawn in ink. Server-rendered, a table that scrolls
 * sideways on a phone. With `sort`, every column's header is a link to the whole list in that order (a block's list,
 * ordered by the database), and a phone gets the same orders as a row of choices above its cards.
 */
export function SampleCaseTable({
  rows,
  label,
  mark,
  phoneRows,
  sort,
}: {
  rows: readonly SampleCaseRow[];
  label: string;
  mark?: string;
  /** The rows a phone shows as cards, when fewer than the table's (a short list); all of `rows` otherwise. */
  phoneRows?: readonly SampleCaseRow[];
  /** The list's order now, and the address of the list in any column's order. */
  sort?: { by: string; desc: boolean; href: (key: string, desc: boolean) => string; label: string };
}) {
  const cards = phoneRows ?? rows;
  // Six cards, then the rest of the page folded; never folded over the reader's own number.
  const cut = cards.slice(PHONE_FIRST).some((r) => r.receipt === mark) ? cards.length : PHONE_FIRST;
  const first = cards.slice(0, cut);
  const folded = cards.slice(cut);
  const card = (r: SampleCaseRow) => {
          const tint = SAMPLE_GROUP_TINT[r.grp] ?? "flat";
          const own = r.receipt === mark;
          return (
            <li key={r.receipt} className={`border-2 border-border bg-card p-3 ${OWN_ROW}`}>
              <p className="font-mono font-semibold">
                <ListedReceipt receipt={r.receipt} marked={own} />
              </p>{" "}
              <p className="text-sm">{r.form ? keepWhole(r.form) : "Form not shown"}</p>{" "}
              <p className="mt-1 inline-flex items-center gap-2 font-semibold">
                <span aria-hidden="true" className={`inline-block size-3 shrink-0 border border-foreground ${CASE_STATUS_FILL[tint]}`} />
                {SAMPLE_GROUP_WORD[r.grp] ?? r.grp}
              </p>{" "}
              <p className={`text-sm ${QUIET}`}>{r.status}</p>{" "}
              <p className={`mt-1 text-sm ${QUIET}`}>
                We first saw it {formatAsOf(r.since_on) ?? r.since_on}, last checked it {formatAsOf(r.checked_on) ?? r.checked_on}
              </p>{" "}
            </li>
          );
  };
  return (
    <>
      {sort ? (
        <ServerSortChoices
          columns={BLOCK_NUMBER_COLUMNS}
          sort={sort.by}
          desc={sort.desc}
          href={sort.href}
          label={sort.label}
          className="mt-4 sm:hidden"
        />
      ) : null}{" "}
      {/* On a phone, a card a number: the table's five columns didn't fit and its status sat off screen (Nov 29 2026). */}
      <div className="mt-4 sm:hidden">
        <ul className="space-y-2" aria-label={label}>
          {first.map(card)}
        </ul>
        {folded.length > 0 ? (
          <PhoneFold title={<span className="font-semibold">{`${folded.length} more on this page`}</span>} className="mt-2" phoneOnly>
            <ul className="mt-2 space-y-2" aria-label={`${label}, continued`}>
              {folded.map(card)}
            </ul>
          </PhoneFold>
        ) : null}
      </div>{" "}
    <ScrollBox className="mt-4 hidden sm:block" label={label}>
      <table className="w-full min-w-[640px] border-collapse text-left text-base">
        <caption className="sr-only">{label}</caption>
        {sort ? (
          <ServerSortHead
            columns={BLOCK_NUMBER_COLUMNS}
            sort={sort.by}
            desc={sort.desc}
            href={sort.href}
            rowClassName="border-b-2 border-border bg-tint"
          />
        ) : (
          <thead>
            <tr className="border-b-2 border-border bg-tint">
              {BLOCK_NUMBER_COLUMNS.map((c) => (
                <th key={c.key} scope="col" className="px-4 py-2 font-semibold">
                  {c.label}{" "}
                </th>
              ))}
            </tr>
          </thead>
        )}
        <tbody>
          {rows.map((r) => {
            const tint = SAMPLE_GROUP_TINT[r.grp] ?? "flat";
            const own = r.receipt === mark;
            return (
              <tr key={r.receipt} className={`border-b border-border ${OWN_ROW}`}>
                <th scope="row" className="px-4 py-2 font-mono font-semibold">
                  <ListedReceipt receipt={r.receipt} marked={own} />{" "}
                </th>
                <td className="px-4 py-2">{r.form ? keepWhole(r.form) : "Not shown"}{" "}</td>
                <td className="px-4 py-2">
                  <span className="inline-flex items-center gap-2 font-semibold">
                    <span aria-hidden="true" className={`inline-block size-3 shrink-0 border border-foreground ${CASE_STATUS_FILL[tint]}`} />
                    {SAMPLE_GROUP_WORD[r.grp] ?? r.grp}
                  </span>{" "}
                  <span className={`block text-sm ${QUIET}`}>{r.status}</span>{" "}
                </td>
                <td className="px-4 py-2 whitespace-nowrap">{formatAsOf(r.since_on) ?? r.since_on}{" "}</td>
                <td className="px-4 py-2 whitespace-nowrap">{formatAsOf(r.checked_on) ?? r.checked_on}{" "}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </ScrollBox>
    </>
  );
}
