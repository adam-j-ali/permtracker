import { BarRows, type BarRow } from "@/components/data/BarRows";
import { KeepWhole, keepWhole } from "@/components/ui/keep-whole";
import { ListPages } from "@/components/ui/list-pages";
import { SearchParamsBoundary } from "@/hooks/useUrlSearchParams";
import type { PostedDecidedData } from "@/lib/db/postedDecided";
import { marginWords } from "@/lib/floors";
import { SECTION_TITLE } from "@/lib/pageTitle";
import type { PostedDecidedRow } from "@/lib/postedDecided";
import { offersPremium } from "@/lib/uscisPremium";
import { monthsPhrase } from "@/lib/uscisQuarterlyShape";
import { longDate, monthYear } from "@convex/lib/months";

export const POSTED_DECIDED_ID = "posted-and-decided";
/** The section's heading, and the words of the link to it. */
export const POSTED_DECIDED_TITLE = "What USCIS posted when people filed, and how many are decided now";

const PER_PAGE = 10;

const inHundred = (share: number) => Math.round(share * 100);

const at = (differs: PostedDecidedRow["differs"]) =>
  differs === "office" ? " at the slowest office" : differs === "category" ? " at the longest category" : differs ? " at the longest category or office" : "";

const share = (r: PostedDecidedRow & { decided: number }) => `${inHundred(r.decided)} in 100${r.margin === null ? "" : `, ${marginWords(r.margin)}`}`;

/** The newest month said aloud. */
function newestSentence(r: PostedDecidedRow, asOf: string): string | null {
  if (r.decided === null) return null;
  const posted = `${r.differs ? "at most " : ""}${monthsPhrase(r.months)}`;
  return `When people filed in ${monthYear(r.month)}, USCIS posted ${posted}. By ${longDate(asOf)}, ${share({ ...r, decided: r.decided })} of them had a decision.`;
}

/** The time USCIS posted when each month was filed, beside how many of that month have a decision now. */
export function PostedDecided({ form, data, className }: { form: string; data: PostedDecidedData; className?: string }) {
  const bars: BarRow[] = data.rows.map((r) => ({
    key: r.month,
    label: `Filed in ${monthYear(r.month)}`,
    sub: `USCIS posted ${monthsPhrase(r.months)}${at(r.differs)}. That time ran out in ${monthYear(r.ranOut.slice(0, 7))}.`,
    value: r.decided,
    nullText: "Too few to say",
    text: r.decided === null ? "" : share({ ...r, decided: r.decided }),
    tone: "info",
  }));
  const listId = `${POSTED_DECIDED_ID}-list`;
  const aloud = newestSentence(data.rows[0]!, data.asOf);
  return (
    <section id={POSTED_DECIDED_ID} aria-labelledby={`${POSTED_DECIDED_ID}-title`} className={`scroll-mt-24 ${className ?? ""}`}>
      <h2 id={`${POSTED_DECIDED_ID}-title`} className={SECTION_TITLE}>
        {POSTED_DECIDED_TITLE}
      </h2>{" "}
      <p className="mt-2 max-w-3xl text-base leading-relaxed text-muted-foreground">
        A posted time is the time within which USCIS finished 8 in 10 of the cases it closed over six months, so it looks back.
      </p>{" "}
      {aloud ? (
        <p className="mt-2 max-w-3xl text-base leading-relaxed">
          <KeepWhole>{aloud}</KeepWhole>
        </p>
      ) : null}{" "}
      {offersPremium(form) ? (
        <p className="mt-2 max-w-3xl text-base leading-relaxed">{keepWhole(`Some ${form}s are filed with premium processing and decided in weeks, which raises the share.`)}</p>
      ) : null}{" "}
      <BarRows id={listId} inline rows={bars} max={1} label={`${form}: the share decided by filing month`} className="mt-5" />{" "}
      <SearchParamsBoundary>
        <ListPages listId={listId} total={bars.length} perPage={PER_PAGE} phonePerPage={PER_PAGE} paramKey="posted" noun="months" />
      </SearchParamsBoundary>
    </section>
  );
}
