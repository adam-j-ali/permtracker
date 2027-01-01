import { IntentLink } from "@/components/ui/intent-link";
import { ListPages } from "@/components/ui/list-pages";

import type { WarnNotice as Notice } from "@/lib/db/warn";
import { neutralPageEntry } from "@/lib/privacy/withheld";
import { FILED_CAVEAT, filedLine, filedThroughLine, type WarnFiled } from "@/lib/warnFiled";
import { warnDate, warnStateName } from "@/lib/warnStates";
import { TWO_YEARS_PATH } from "@/lib/layoffTwoYears";
import { formatInt } from "@/lib/format";

/**
 * A sponsor's WARN notices, on its own page. One line per filing as the
 * state printed it, with the state named, because a notice is a public
 * filing and not a finding of anything. The layoff rule the reader may be
 * wondering about is linked rather than restated.
 *
 * The site sits on a second line where the state gives one. Without it, two
 * notices a company filed the same day for different sites print identically
 * and read as a duplicate.
 */

// New Jersey and Pennsylvania print a notice's month, not its day: "October 2026".
const long = (iso: string) => warnDate(iso, "long");

const LIST_ID = "layoff-notices";
const PER_PAGE = 10;
const PHONE_PER_PAGE = 5;

export function WarnNoticeBand({
  slug,
  rows,
  pageName,
  level = 2,
  className = "mt-8",
  filed,
  twoYears,
}: {
  /** The page's own slug (src/lib/privacy/withheld.ts). */
  slug: string;
  rows: Notice[];
  pageName: string;
  /** PERM cases filed since each notice; an employer it doesn't hold says nothing. */
  filed?: WarnFiled | null;
  /** The employer's applications, and those filed within two years of a notice; absent when it isn't in that count. */
  twoYears?: { applications: number; within: number } | null;
  /** 3 inside a page part that has its own heading. */
  level?: 2 | 3;
  className?: string;
}) {
  if (rows.length === 0) return null;
  const counts = rows[0]?.employerSlug ? filed?.filed[rows[0].employerSlug] : undefined;
  const Heading = level === 3 ? "h3" : "h2";
  return (
    <section id="layoffs" className={`${className} scroll-mt-14 border-2 shadow-hard p-5 sm:p-6 bg-card border-border`} aria-labelledby="warn-heading">
      <Heading id="warn-heading" className="font-heading text-xl font-bold">
        Layoff notices filed by {pageName}
      </Heading>{" "}
      <p className="mt-2 max-w-3xl text-sm leading-relaxed text-muted-foreground">
        {rows.length > 1 ? `${formatInt(rows.length)} since ${long(rows[rows.length - 1]!.noticeDate)}, newest first. ` : ""}
        Notices of a mass layoff or closing filed with the state under the WARN Act, as the state printed them,
        matched to this sponsor by name.{" "}
        <IntentLink href="/guides/employer-layoffs-and-your-perm" className="link">
          What a layoff means for a PERM
        </IntentLink>
        .
      </p>{" "}
      {filed && counts ? (
        <p className="mt-2 max-w-3xl text-sm leading-relaxed">{`${FILED_CAVEAT} ${filedThroughLine(filed.through)}`}</p>
      ) : null}{" "}
      {twoYears ? (
        <p className="mt-2 max-w-3xl text-sm leading-relaxed">
          {`${formatInt(twoYears.within)} of its ${formatInt(twoYears.applications)} PERM applications we can check came within two years of a notice in the same state: those filed since October 2024 and decided, in a state whose list of notices goes back far enough.`}{" "}
          <IntentLink href={TWO_YEARS_PATH} className="link">
            Who files after a layoff
          </IntentLink>
        </p>
      ) : null}{" "}
      <ul id={LIST_ID} className="mt-4 divide-y divide-border/40 border-t border-border/40">
        <WarnNoticeItems rows={rows} counts={counts} linked={!neutralPageEntry("employer", slug)} />
      </ul>{" "}
      {rows.length > PHONE_PER_PAGE ? (
        <ListPages listId={LIST_ID} total={rows.length} perPage={PER_PAGE} phonePerPage={PHONE_PER_PAGE} paramKey="notices" noun="notices" />
      ) : null}
    </section>
  );
}

/** One line per notice, as the state printed it: the employer's page and the case page's layoff check both list them so. */
export function WarnNoticeItems({ rows, counts, linked = true }: { rows: Notice[]; counts?: WarnFiled["filed"][string]; linked?: boolean }) {
  return (
    <>
        {rows.map((r) => (
          <li key={r.id} className="py-3 text-sm leading-relaxed">
            <span className="font-bold">{long(r.noticeDate)}</span>
            {r.kind ? `, ${r.kind.toLowerCase()}` : ""}
            {r.employees !== null ? `, ${r.employees.toLocaleString("en-US")} ${r.employees === 1 ? "employee" : "employees"}` : ""}
            {r.county ? `, ${r.county}` : ""}
            {r.effectiveDate ? `, effective ${long(r.effectiveDate)}` : ""}.{" "}
            {linked ? (
              <a target="_blank" href={r.sourceUrl} rel="noopener noreferrer" className="link">
                {warnStateName(r.state)} WARN report
              </a>
            ) : null}{" "}
            {counts?.[r.noticeDate] ? <span className="block">{filedLine(counts[r.noticeDate]!)}{" "}</span> : null}
            {r.site ? <span className="block text-muted-foreground">{r.site}</span> : null}
          {" "}</li>
        ))}
    </>
  );
}
