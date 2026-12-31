"use client";

import Link from "next/link";
import { IntentLink } from "@/components/ui/intent-link";

import { MonthFrameBoxes, useMonthFrame } from "@/components/data/MonthFrame";
import { FilterableStatTable, type CsvSpec, type StatColumn } from "@/components/tools/FilterableStatTable";
import { useQueryString } from "@/components/ui/pagination";
import { behindLabel, IV_CATEGORY_LABEL, monthsBehind, type IvCategory } from "@/lib/consular/scheduling";
import { countriesOf, postHref, postsNamed } from "@/lib/consular/postNamed";
import { postNameFromSlug } from "@/lib/consular/postName";
import type { PostIssuedMonths, PostSummary } from "@/lib/db/consularPosts";
import { formatInt } from "@/lib/format";
import { formatShareOf } from "@convex/lib/format";
import { monthSpanWords } from "@/lib/timeFrame";

/**
 * Every consulate: the month NVC is scheduling in each category, as State printed it with how far
 * back that is from State's update, and the immigrant visas the post issued in the newest 12
 * published months. Sorted by employment visas, so the posts most PERM cases reach come first.
 */
/** A post's visas issued, or a plain word when State's tables couldn't be read (never a 0 that isn't one). */
function IssuedCell({ n }: { n: number | null }) {
  return n === null ? (
    <span className="text-muted-foreground">Not available</span>
  ) : (
    <span className="tabular-nums">{formatInt(n)}</span>
  );
}

/**
 * The posts with their two visa columns over the months picked (the newest 12 until then). The pick is in the address,
 * so the count at the top of the page and the table read the same months.
 */
function useCountedPosts(posts: PostSummary[], byMonth: PostIssuedMonths | null) {
  const first = byMonth?.months[0] ?? "";
  const newest = byMonth?.months[byMonth.months.length - 1] ?? "";
  const { pick, span, set } = useMonthFrame(first, newest);
  const counted = byMonth ? (span ?? { from: first, to: newest }) : null;
  const picked = counted && byMonth ? byMonth.months.flatMap((m, i) => (m >= counted.from && m <= counted.to ? [i] : [])) : [];
  const rows =
    byMonth && span
      ? posts.map((p) => {
          if (p.issued === null) return p;
          const own = byMonth.posts[p.key];
          const sum = (at: 0 | 1) => picked.reduce((a, i) => a + (own?.[i * 2 + at] ?? 0), 0);
          return { ...p, employment: sum(0), issued: sum(1) };
        })
      : posts;
  const period = picked.length === 12 || !counted ? "12 months" : counted.from === counted.to ? monthSpanWords(counted).slice(3) : `${picked.length} months`;
  return { first, newest, pick, set, counted, rows, period };
}

/**
 * How many immigrant visas the consulates issued in the months picked, how many of them employment-based, and the
 * control that picks those months. Without the month-by-month counts it totals the newest 12 months, with no picker.
 */
export function ConsularVisaCount({ posts, byMonth = null, className }: { posts: PostSummary[]; byMonth?: PostIssuedMonths | null; className?: string }) {
  const { first, newest, pick, set, counted, rows } = useCountedPosts(posts, byMonth);
  const all = rows.reduce((a, p) => a + (p.issued ?? 0), 0);
  const employment = rows.reduce((a, p) => a + (p.employment ?? 0), 0);
  if (!counted || all === 0) return null;
  return (
    <div className={className}>
      <p className="max-w-3xl text-lg leading-relaxed" aria-live="polite">
        {`Consulates issued ${formatInt(all)} immigrant visas ${monthSpanWords(counted)}, ${formatInt(employment)} of them (${formatShareOf(employment, all)}) employment-based.`}
      </p>{" "}
      <div className="mt-4">
        <MonthFrameBoxes pick={pick ?? { kind: "last", months: 12 }} set={(next) => set(next?.kind === "last" && next.months === 12 ? null : next)} first={first} newest={newest} label="Pick the months of visas counted" />
      </div>
    </div>
  );
}

/** The consulates the search in the address names that have no row below, since they issue no immigrant visas. */
function WorkPostsNamed({ posts }: { posts: readonly PostSummary[] }) {
  const named = postsNamed(new URLSearchParams(useQueryString()).get("q") ?? "", { consular: true });
  const others = (named?.posts ?? []).filter((page) => !posts.some((p) => p.slug === page));
  if (!others.length) return null;
  return (
    <p className="mb-3 flex flex-wrap items-center gap-x-4 text-base">
      <span>{`For work, student and visitor visas${named?.country ? ` in ${named.country}` : ""}:`}</span>{" "}
      {others.map((page) => (
        <span key={page}>
          <IntentLink href={postHref(page)} className="link inline-flex min-h-11 items-center font-bold">
            {postNameFromSlug(page)}
          </IntentLink>{" "}
        </span>
      ))}
    </p>
  );
}

/**
 * The table's two visa columns count the months picked at the top of the page (the newest 12 until then).
 * Without the month-by-month counts the columns stay the newest 12 months, with no picker.
 */
export function ConsularPostsTable({ posts, asOf, byMonth = null, rowsFor }: {
  posts: PostSummary[];
  asOf: string | null;
  byMonth?: PostIssuedMonths | null;
  /** Each post's scheduling rows in the master search, by its key; a post with none there has no link. */
  rowsFor?: Readonly<Record<string, string>>;
}) {
  const { counted, rows, period } = useCountedPosts(posts, byMonth);
  const month = (cat: IvCategory): StatColumn<PostSummary> => ({
    key: cat,
    label: IV_CATEGORY_LABEL[cat],
    // Sorted by how far back, so "most behind" is one click.
    sortValue: (p) => (asOf ? monthsBehind(p.now?.[cat], asOf) : null),
    numeric: true,
    secondary: cat !== "employment",
    render: (p) =>
      p.now && asOf ? (
        <span className="block sm:whitespace-nowrap">
          <span className="tabular-nums">{p.now[cat].printed || "Not shown"}</span>{" "}
          <span className="block text-sm text-muted-foreground">{behindLabel(p.now[cat], asOf)}</span>
        </span>
      ) : (
        <span className="text-muted-foreground">Not in State&apos;s table</span>
      ),
  });
  const columns: StatColumn<PostSummary>[] = [
    {
      key: "name",
      label: "Post (US embassy or consulate)",
      sortValue: (p) => p.name,
      render: (p) => (
        <Link href={`/consular-posts/${p.slug}`} className="link inline-flex min-h-11 items-center font-bold">
          {p.name}
        </Link>
      ),
    },
    month("employment"),
    month("family"),
    month("immediate"),
    {
      key: "employmentIssued",
      label: `Employment visas, ${period}`,
      numeric: true,
      // Its long header leaves no room for the month beside it on a phone.
      fold: true,
      sortValue: (p) => p.employment,
      render: (p) => <IssuedCell n={p.employment} />,
    },
    {
      key: "issued",
      label: `All immigrant visas, ${period}`,
      numeric: true,
      secondary: true,
      sortValue: (p) => p.issued,
      render: (p) => <IssuedCell n={p.issued} />,
    },
    ...(rowsFor
      ? [
          {
            key: "updates",
            label: "Every update",
            sortValue: () => null,
            fold: true,
            render: (p: PostSummary) =>
              rowsFor[p.key] ? (
                <Link href={rowsFor[p.key]!} prefetch={false} className="link inline-flex min-h-11 items-center" aria-label={`See rows: every scheduling update for ${p.name}`}>
                  See rows
                </Link>
              ) : null,
          } satisfies StatColumn<PostSummary>,
        ]
      : []),
  ];
  const csv: CsvSpec<PostSummary> = {
    filename: "consular-posts.csv",
    header: ["consulate", "employment_month", "family_month", "immediate_month", "state_update", "months_from", "months_to", "employment_visas", "immigrant_visas"],
    row: (p) => [p.name, p.now?.employment.printed ?? null, p.now?.family.printed ?? null, p.now?.immediate.printed ?? null, asOf, counted?.from ?? null, counted?.to ?? null, p.employment, p.issued],
  };
  return (
    <>
      <WorkPostsNamed posts={posts} />
      <FilterableStatTable
        rows={rows}
        columns={columns}
        searchText={(p) => [p.name, ...countriesOf(p.slug)].join(" ")}
        suggestText={(p) => p.name}
        searchPlaceholder="Manila, Mumbai, India…"
        initialSort="employmentIssued"
        address=""
        caption="Every consulate: the month NVC is scheduling in each category, and the immigrant visas it issued"
        noun="consulates"
        csv={csv}
        pageSize={25}
        queryFromUrl
      />
    </>
  );
}
