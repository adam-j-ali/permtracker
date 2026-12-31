import { IntentLink } from "@/components/ui/intent-link";

import { GREEN_CARD_FIELD_LABELS } from "@/lib/perm";
import { PagedTable } from "@/components/ui/paged-table";
import type { PostIssuedMonths, PostSummary } from "@/lib/db/consularPosts";
import { formatInt } from "@/lib/format";
import { monthYear } from "@convex/lib/months";
import { SECTION_TITLE } from "@/lib/pageTitle";

const VISAS_URL = "https://travel.state.gov/content/travel/en/legal/visa-law0/visa-statistics/immigrant-visa-statistics/monthly-immigrant-visa-issuances.html";

/** Each consulate that issued an immigrant visa in the newest month held, most employment visas first, then most of all. */
export function newestMonthRows(posts: readonly PostSummary[], byMonth: PostIssuedMonths) {
  const at = (byMonth.months.length - 1) * 2;
  return posts
    .flatMap((p) => {
      const own = byMonth.posts[p.key];
      const all = own?.[at + 1] ?? 0;
      return all > 0 ? [{ slug: p.slug, name: p.name, employment: own?.[at] ?? 0, all }] : [];
    })
    .sort((a, b) => b.employment - a.employment || b.all - a.all || a.name.localeCompare(b.name));
}

/**
 * How many immigrant visas each consulate issued in the newest month of State's tables we hold, employment ones in a column
 * of their own: ten rows and a pager, every column sorts. Drawn from the counts the page already reads.
 */
export function NewestMonthByPost({ posts, byMonth, className }: { posts: readonly PostSummary[]; byMonth: PostIssuedMonths | null; className?: string }) {
  const newest = byMonth?.months.at(-1);
  const rows = byMonth ? newestMonthRows(posts, byMonth) : [];
  const month = monthYear(newest);
  if (!month || rows.length === 0) return null;
  const sum = (k: "employment" | "all") => rows.reduce((a, r) => a + r[k], 0);
  return (
    <section className={className} aria-labelledby="newest-month">
      <h2 id="newest-month" className={SECTION_TITLE}>
        {`Visas each consulate issued in ${month}`}
      </h2>{" "}
      <p className="mt-2 max-w-3xl text-base leading-relaxed text-muted-foreground">
        {`${formatInt(rows.length)} consulates issued ${formatInt(sum("all"))} immigrant visas, ${formatInt(sum("employment"))} of them employment-based.`}
      </p>{" "}
      <PagedTable
        className="mt-4 max-w-3xl"
        label={`Immigrant visas each consulate issued in ${month}`}
        noun="consulates"
        sortParam="newest"
        perPage={10}
        tableClassName="w-full"
        headClassName="border-b-2 border-border text-sm text-muted-foreground"
        columns={[
          { key: "consulate", label: GREEN_CARD_FIELD_LABELS.consularPost, className: "py-1.5 pr-3 text-left font-bold", keys: rows.map((r) => r.name) },
          { key: "employment", label: "Employment", className: "py-1.5 pr-3 text-right font-bold", keys: rows.map((r) => r.employment), descending: true },
          { key: "all", label: "All immigrant visas", className: "py-1.5 text-right font-bold", keys: rows.map((r) => r.all), descending: true },
        ]}
        rows={rows.map((r) => (
          <tr key={r.slug} className="border-b border-border">
            <th scope="row" className="pr-3 text-left font-semibold">
              <IntentLink href={`/consular-posts/${r.slug}`} prefetch={false} className="link inline-flex min-h-11 items-center">
                {r.name}
              </IntentLink>{" "}
            </th>
            <td className="pr-3 text-right tabular-nums">{formatInt(r.employment)}{" "}</td>
            <td className="text-right tabular-nums">{formatInt(r.all)}{" "}</td>
          </tr>
        ))}
      />{" "}
      <p className="mt-3 text-sm text-muted-foreground">
        Source:{" "}
        <a href={VISAS_URL} className="link" target="_blank" rel="noopener noreferrer">
          U.S. Department of State, monthly immigrant visa issuances by post
        </a>
        {`. ${month} is the newest month we have from it.`}
      </p>
    </section>
  );
}
