import { IntentLink } from "@/components/ui/intent-link";
import { keepWhole } from "@/components/ui/keep-whole";
import { PhoneFold } from "@/components/ui/phone-fold";
import { ScrollBox } from "@/components/ui/scroll-box";
import { ServerSortChoices, ServerSortHead } from "@/components/ui/server-sort-head";
import { formatAsOf } from "@/lib/dolFormat";
import { CASE_STATUS_MARK } from "@/lib/statusTone";
import { SAMPLE_GROUP_TINT, SAMPLE_GROUP_WORD } from "@/lib/uscisSample";
import { DECISION_COLUMNS, type ShownDecision } from "@/lib/uscisDecisions";

/** The days a block's cases were received, as one short phrase, or that they aren't known (a service center number's). */
export function receivedWords(r: Pick<ShownDecision, "receivedFrom" | "receivedTo">): string {
  if (!r.receivedFrom || !r.receivedTo) return "Received day not known";
  const from = formatAsOf(r.receivedFrom) ?? r.receivedFrom;
  return r.receivedFrom === r.receivedTo ? from : `${from} to ${formatAsOf(r.receivedTo) ?? r.receivedTo}`;
}

/** The cards a phone shows before the fold. */
const PHONE_FIRST = 6;

/**
 * A day's decisions, one row a case: the receipt number as its block and four stars (linking the block's page), the
 * form, what USCIS decided in its own words beside the group's colour, and when the block's cases were received. A card
 * a case on a phone, a table that scrolls sideways from a tablet up. Server-rendered. With `sort`, each header is a
 * link to the whole day's list in that order, and a phone gets the same orders as a row of choices above its cards.
 */
export function DecisionTable({
  rows,
  label,
  sort,
}: {
  rows: readonly ShownDecision[];
  label: string;
  /** The list's order now, the address of the list in any column's order, and what the phone's row of orders is called. */
  sort?: { by: string; desc: boolean; href: (key: string, desc: boolean) => string; label: string };
}) {
  const number = (r: ShownDecision) =>
    r.block ? (
      <IntentLink href={`/uscis-receipt-blocks/${r.block}`} className="link py-3 font-mono font-semibold sm:py-0">
        {r.shown}
      </IntentLink>
    ) : (
      <span className="font-mono font-semibold">{r.shown}</span>
    );
  const card = (r: ShownDecision, i: number) => (
          <li key={`${r.shown}-${i}`} className="border-2 border-border bg-card p-3">
            {" "}
            <p>{number(r)}</p>{" "}
            <p className="text-sm">{r.form ? keepWhole(r.form) : "Form not shown"}</p>{" "}
            <p className="mt-1 inline-flex items-center gap-2 font-semibold">
              <span aria-hidden="true" className={`inline-block size-3 shrink-0 border border-foreground ${CASE_STATUS_MARK[SAMPLE_GROUP_TINT[r.grp] ?? "flat"]}`} />
              {SAMPLE_GROUP_WORD[r.grp] ?? r.grp}
            </p>{" "}
            <p className="text-sm text-muted-foreground">{r.status}</p>{" "}
            <p className="mt-1 text-sm text-muted-foreground">{r.receivedFrom ? `Received ${receivedWords(r)}` : receivedWords(r)}</p>
          </li>
  );
  return (
    <>
      {sort ? (
        <ServerSortChoices
          columns={DECISION_COLUMNS}
          sort={sort.by}
          desc={sort.desc}
          href={sort.href}
          label={sort.label}
          className="mt-4 sm:hidden"
        />
      ) : null}{" "}
      {/* A phone shows six cards and folds the rest of the page, so the list never runs on for screens. */}
      <div className="mt-4 sm:hidden">
        <ul className="space-y-2" aria-label={label}>
          {rows.slice(0, PHONE_FIRST).map(card)}
        </ul>
        {rows.length > PHONE_FIRST ? (
          <PhoneFold title={<span className="font-semibold">{`${rows.length - PHONE_FIRST} more on this page`}</span>} className="mt-2" phoneOnly>
            <ul className="mt-2 space-y-2" aria-label={`${label}, continued`}>
              {rows.slice(PHONE_FIRST).map(card)}
            </ul>
          </PhoneFold>
        ) : null}
      </div>{" "}
      <ScrollBox className="mt-4 hidden sm:block" label={label}>
        <table className="w-full min-w-[640px] border-collapse text-left text-base">
          <caption className="sr-only">{label}</caption>
          {sort ? (
            <ServerSortHead
              columns={DECISION_COLUMNS}
              sort={sort.by}
              desc={sort.desc}
              href={sort.href}
              rowClassName="border-b-2 border-border bg-tint"
            />
          ) : (
            <thead>
              <tr className="border-b-2 border-border bg-tint">
                {DECISION_COLUMNS.map((c) => (
                  <th key={c.key} scope="col" className="px-4 py-2 font-semibold">
                    {c.label}{" "}
                  </th>
                ))}
              </tr>
            </thead>
          )}
          <tbody>
            {rows.map((r, i) => (
              <tr key={`${r.shown}-${i}`} className="border-b border-border align-top">
                <td className="px-4 py-2">{number(r)}{" "}</td>
                <td className="px-4 py-2">{r.form ? keepWhole(r.form) : "Not shown"}{" "}</td>
                <td className="px-4 py-2">
                  <span className="inline-flex items-center gap-2 font-semibold">
                    <span aria-hidden="true" className={`inline-block size-3 shrink-0 border border-foreground ${CASE_STATUS_MARK[SAMPLE_GROUP_TINT[r.grp] ?? "flat"]}`} />
                    {SAMPLE_GROUP_WORD[r.grp] ?? r.grp}
                  </span>{" "}
                  <span className="block text-sm text-muted-foreground">{r.status}</span>{" "}
                </td>
                <td className="px-4 py-2 whitespace-nowrap">{receivedWords(r)}{" "}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </ScrollBox>
    </>
  );
}
