/**
 * The day's one email to an account that manages cases: every change DOL or USCIS made since the last one, decisions
 * first (convex/caseDayEmail.ts). Each row is the case, what it is now, what it was, and what to answer by when a change
 * asks for it, edged in the status's colour. The words carry the status; the colour repeats it.
 */
import { EmailLayout, ItemList, MainButton, Para, Small, STATUS_BLOCK } from "./components";
import { SITE_URL } from "../../convex/lib/links";
import { CASE_DAY_ROWS_SHOWN, caseDaySubject, type CaseDayRow } from "../../convex/lib/caseDay";

export interface CaseDayProps {
  rows: CaseDayRow[];
  /** Every change in the email, the ones past the rows included. */
  total: number;
}

export function CaseDay({ rows, total }: CaseDayProps) {
  const title = caseDaySubject(total);
  const more = total - rows.length;
  return (
    <EmailLayout previewText={rows.map((r) => `${r.name}: ${r.status}`).join(". ")} hero={{ title, tint: rows.some((r) => r.tint === "bad") ? "bad" : "blue" }}>
      <ItemList
        items={rows.map((r) => ({
          mark: STATUS_BLOCK[r.tint].fill,
          over: r.name,
          title: r.status,
          body: r.answer ?? undefined,
          note: r.from ? `Before: ${r.from}` : "Updated, with no new status",
        }))}
      />
      {more > 0 ? <Para>{`And ${more} more, on your cases page.`}</Para> : null}
      <MainButton href={`${SITE_URL}/cases`}>See your cases</MainButton>
      <Small>You get one of these a day at most. Choose when in Settings, under Notifications.</Small>
    </EmailLayout>
  );
}

const sample: CaseDayRow[] = [
  { name: "A. Rivera at Globex Corporation", status: "Certified", from: "Analyst Review", tint: "good", answer: null },
];

CaseDay.PreviewProps = { rows: sample.slice(0, CASE_DAY_ROWS_SHOWN), total: 1 } satisfies CaseDayProps;
