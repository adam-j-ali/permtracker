import type { Metadata } from "next";
import { COMPARE_FRAME, CompareHead } from "./CompareShell";
import { Fragment } from "react";
import { IntentLink } from "@/components/ui/intent-link";

import { EmployerComparePicker } from "@/components/entities/EmployerComparePicker";
import { DataProvenance } from "@/components/data/DataProvenance";
import { openGraphBase } from "@/lib/openGraphBase";
import { withSocialCard } from "@/lib/socialCard";
import { COMPARE_PATH, compareHref, compareSlugs } from "@/lib/employerCompare";
import { approvalRate, entityHref } from "@/lib/entityPayload";
import { wilsonInterval } from "@convex/lib/wilson";
import { stateName } from "@/lib/usStateNames";
import { entityFacets, entityPending, resolveEntity, type EntityFacets, type EntityPending, type ResolvedEntity } from "@/lib/db/entityDetail";
import { getSponsorProfile } from "@/lib/db/sponsorIndex";
import { partValue, type SponsorPart } from "@/lib/sponsorProfile";
import { formatDollars, formatInt, formatPercent } from "@/lib/format";
import { softFail } from "@/lib/softRead";
import { KeepWhole, keepWhole } from "@/components/ui/keep-whole";
import { CARD_TITLE } from "@/lib/pageTitle";

/**
 * Two to four employers side by side (four since Dec 14 2026; the address is src/lib/employerCompare.ts, and a link
 * naming two reads as it did).
 *
 * The honest version of a "transfer risk calculator": the records next to
 * each other, every figure from DOL's files with its floor and interval,
 * and no score. Which one is the safer sponsor depends on the reader's own
 * facts (the I-140 stage, the priority date, the role), and the page says
 * that instead of pretending to know it.
 *
 * Reads `searchParams`, so it is rendered per request: an indexed entity
 * read, a pending row and a facet set for each employer, four at most.
 * robots.txt keeps crawlers off the query form, because the number of sets
 * grows with the employer count to the fourth.
 */

const TITLE = "Compare Employers";
const DESCRIPTION =
  "Up to four PERM sponsors side by side, from DOL's files: filings, approval rate, median days and wage, and the occupations and states each files for.";

export const metadata: Metadata = withSocialCard({
  title: TITLE,
  description: DESCRIPTION,
  alternates: { canonical: COMPARE_PATH },
  robots: { index: false, follow: true },
  openGraph: { ...openGraphBase, title: `${TITLE} | PERM Tracker`, description: DESCRIPTION, url: COMPARE_PATH },
}, "employer-compare");

const MIN_FOR_RATE = 30;
/** The table's least width by how many employers it holds, so each column keeps room for its figures. */
const TABLE_WIDTH: Record<number, string> = { 2: "min-w-[640px]", 3: "min-w-[820px]", 4: "min-w-[1000px]" };

interface Side {
  entity: ResolvedEntity;
  pending: EntityPending | null;
  facets: EntityFacets;
  /** Its parts ranked among other sponsors (sponsor_index), by part id. */
  parts: Map<string, SponsorPart>;
}

async function loadSide(slug: string): Promise<Side | null> {
  const entity = await resolveEntity("employer", slug);
  if (!entity) return null;
  const [pending, facets, profile] = await Promise.all([
    entityPending("employer", entity.canonicalSlug),
    entityFacets("employer", entity.canonicalSlug),
    getSponsorProfile(entity.canonicalSlug).catch(softFail("perm-employers/compare/page.getSponsorProfile", null)),
  ]);
  return { entity, pending, facets, parts: new Map((profile?.parts ?? []).map((p) => [p.id, p])) };
}

/** A ranked part's figure and where it stands, or why there's none. */
function partCell(s: Side, id: SponsorPart["id"], none: string): string {
  const p = s.parts.get(id);
  if (!p) return none;
  const share = Math.round(p.pct * 100);
  return `${partValue(p)} (${share >= 100 ? "top" : share <= 0 ? "bottom" : `higher than ${share}%`} of ${formatInt(p.of)})`;
}

const int = (n: number | null | undefined) => (n === null || n === undefined ? "n/a" : formatInt(n));
const usd = (n: number | null | undefined) => (n === null || n === undefined ? "n/a" : formatDollars(n));

function rateCell(certified: number, denied: number): string {
  const decided = certified + denied;
  const r = approvalRate({ certified, denied });
  if (r === null || decided < MIN_FOR_RATE) return decided === 0 ? "no decisions" : `withheld under ${MIN_FOR_RATE} decisions`;
  const band = wilsonInterval(denied, decided);
  return band ? `${formatPercent(r, 1)} (denial ${formatPercent(band.lo, 1)} to ${formatPercent(band.hi, 1)})` : formatPercent(r, 1);
}

/**
 * Sets to start from when nothing is picked yet: some of the busiest sponsors
 * in DOL's files. Their slugs are kept across rebuilds, so the links stay good.
 */
const EXAMPLES = [
  { label: "Microsoft and Apple", slugs: ["microsoft-corporation", "apple-inc"] },
  { label: "Microsoft, Apple and Intel", slugs: ["microsoft-corporation", "apple-inc", "intel-corporation"] },
  { label: "FPL Food and JCG Foods of Georgia", slugs: ["fpl-food-llc", "jcg-foods-of-georgia-llc"] },
] as const;

export default async function CompareEmployersPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const slugs = compareSlugs(await searchParams);
  const loaded = await Promise.all(slugs.map((slug) => loadSide(slug)));
  // Two names for one employer (an old slug and its canonical one) are one column.
  const sides: Side[] = [];
  for (const s of loaded) if (s && !sides.some((x) => x.entity.canonicalSlug === s.entity.canonicalSlug)) sides.push(s);
  const missing = loaded.filter((s) => s === null).length;
  const ready = sides.length >= 2;

  const rows: { label: string; value: (s: Side) => string; note?: string }[] = [
    { label: "Rank by volume", value: (s) => `#${int(s.entity.row.rank)}` },
    { label: "PERM filings in the files", value: (s) => int(s.entity.row.total) },
    { label: "Certified", value: (s) => int(s.entity.row.certified) },
    { label: "Denied", value: (s) => int(s.entity.row.denied) },
    { label: "Approval rate", value: (s) => rateCell(s.entity.row.certified ?? 0, s.entity.row.denied ?? 0), note: "of decided cases, with the 95% interval on the denial share" },
    { label: "Median days to a decision", value: (s) => int(s.entity.row.medianDays) },
    { label: "Median offered wage", value: (s) => usd(s.entity.row.medianAnnualWage) },
    { label: "State", value: (s) => (s.entity.row.state ? `${s.entity.row.state}, ${stateName(s.entity.row.state)}` : "n/a") },
    { label: "Pending with DOL now", value: (s) => (s.pending ? int(s.pending.pending) : "n/a"), note: "from DOL's case status" },
    { label: "Oldest pending filing", value: (s) => s.pending?.oldest ?? "n/a" },
    // Ranked among other sponsors with enough cases (sponsor_index).
    { label: "PERM filings in the last 12 months", value: (s) => partCell(s, "perm_recent", "none"), note: "and where it ranks among sponsors that filed any" },
    { label: "H-1B LCAs certified, last 24 months", value: (s) => partCell(s, "lca_24m", "none") },
    { label: "H-1B positions that were transfers", value: (s) => partCell(s, "transfer_share", "too few positions to rate"), note: "a change of employer, over the newest 24 months of LCA detail" },
    { label: "USCIS H-1B approval rate", value: (s) => partCell(s, "uscis_rate", "too few decisions to rate"), note: "last three fiscal years of USCIS's Employer Data Hub" },
    { label: "PERM cases for every 100 new H-1B workers", value: (s) => partCell(s, "perm_per_h1b", "too few new H-1B workers to compare"), note: "PERM cases DOL decided, set against new H-1B workers USCIS approved in the same three fiscal years. This ratio isn't a pass rate." },
  ];

  const facetList = (s: Side, kind: "occupation" | "state") =>
    (s.facets[kind] ?? []).slice(0, 5).map((f) => `${f.label} (${int(f.n)})`).join(", ") || "n/a";

  return (
    <div className={COMPARE_FRAME}>
      <CompareHead />{" "}

      <div className="mt-8">
        <EmployerComparePicker picked={sides.map((s) => ({ slug: s.entity.canonicalSlug, name: s.entity.row.name }))} />
      </div>{" "}

      {/* BEFORE A PAIR, THE PAIRS AND THE SHAPE OF THE ANSWER: three
          comparisons to open in one tap, then the rows a comparison fills in,
          hatched, so the page says what it does before anything is picked.
          Plain links: robots.txt closes the pairs' addresses and this page is
          noindex, and a nofollow on a link to our own page read as the site
          not vouching for it (internal-nofollow.test.ts). */}
      {!ready ? (
        <section aria-label="Start a comparison" className="mt-6">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-sm font-bold">Try one</span>{" "}
            {EXAMPLES.map((e) => (
              <Fragment key={e.label}>
                <IntentLink
                  href={compareHref(e.slugs)}
                  className="inline-flex min-h-11 items-center border-2 border-dashed border-foreground/50 bg-background px-3 text-sm font-bold hover:border-solid hover:bg-sage"
                >
                  {keepWhole(e.label)}
                </IntentLink>{" "}
              </Fragment>
            ))}
          </div>{" "}
          <figure className="mt-6 border-2 border-dashed border-foreground/40 p-4 sm:p-5">
            <figcaption className="font-heading text-lg font-bold">What a comparison lines up</figcaption>{" "}
            <dl aria-hidden="true" className="mt-4 divide-y divide-border/30">
              {rows.slice(0, 8).map((r) => (
                <div
                  key={r.label}
                  className="grid grid-cols-[minmax(0,1fr)_5rem_5rem] items-center gap-3 py-2 sm:grid-cols-[minmax(0,16rem)_8rem_8rem] [&>*]:min-w-0"
                >
                  <dt className="text-sm text-muted-foreground">{keepWhole(r.label)}{" "}</dt>{" "}
                  <dd className="h-4 bg-sage" />{" "}
                  <dd className="h-4 bg-sage" />
                </div>
              ))}
            </dl>
          </figure>
        </section>
      ) : null}{" "}

      {missing > 0 ? (
        <p role="alert" className="mt-6 border-2 border-data-bad bg-soft-bad p-4 text-sm font-bold">
          {missing === 1
            ? "One of those employers isn't in the index. Pick it again from the search."
            : `${missing} of those employers aren't in the index. Pick them again from the search.`}
        </p>
      ) : null}{" "}

      {ready ? (
        <div className="mt-10 relative overflow-x-auto overscroll-x-none border-t-2 border-[var(--object-border)] bg-card">
          <table className={`w-full ${TABLE_WIDTH[sides.length] ?? TABLE_WIDTH[4]} border-collapse text-sm`}>
            <thead className="dark border-b border-black bg-[#141414] text-foreground">
              <tr>
                <th scope="col" className="px-4 py-3 text-left text-sm font-bold">Measure{" "} </th>
                {sides.map((s) => (
                  <Fragment key={s.entity.canonicalSlug}>
                    <th scope="col" className="px-4 py-3 text-left">
                      <IntentLink href={entityHref("employer", s.entity.canonicalSlug)} className="link font-heading text-base">
                        {s.entity.row.name}
                      </IntentLink>{" "}
                    </th>
                  </Fragment>
                ))}
              </tr>
            </thead>
            <tbody translate="no">
              {rows.map((r) => (
                <Fragment key={r.label}>
                  <tr className="border-t-2 border-border align-top">
                    <th scope="row" className="px-4 py-3 text-left font-semibold">
                      {keepWhole(r.label)}{" "}
                      {r.note ? <span className="block text-sm font-normal text-muted-foreground">{keepWhole(r.note)}</span> : null}{" "}
                    </th>
                    {sides.map((s) => (
                      <td key={s.entity.canonicalSlug} className="px-4 py-3 font-heading font-bold">
                        {r.value(s)}{" "}
                      </td>
                    ))}
                  </tr>
                </Fragment>
              ))}
              <tr className="border-t-2 border-border align-top">
                <th scope="row" className="px-4 py-3 text-left font-semibold">Top occupations filed{" "} </th>
                {sides.map((s) => (
                  <td key={s.entity.canonicalSlug} className="px-4 py-3">
                    {facetList(s, "occupation")}{" "}
                  </td>
                ))}
              </tr>
              <tr className="border-t-2 border-border align-top">
                <th scope="row" className="px-4 py-3 text-left font-semibold">Top worksite states{" "} </th>
                {sides.map((s) => (
                  <td key={s.entity.canonicalSlug} className="px-4 py-3">
                    {facetList(s, "state")}{" "}
                  </td>
                ))}
              </tr>
            </tbody>
          </table>
        </div>
      ) : null}{" "}

      {ready ? (
        <section className="mt-8 max-w-3xl border-2 p-5 sm:p-6 bg-card border-border" aria-labelledby="switching">
          <h2 id="switching" className={CARD_TITLE}>
            If you&apos;re moving from one to the other
          </h2>{" "}
          <p className="mt-2 text-base leading-relaxed text-soft">
            Where your own case stands matters more than any figure above.
          </p>
          <ul className="mt-3 list-disc space-y-2 pl-5 text-base leading-relaxed text-soft">
            <li><KeepWhole>{"Before the I-140 is approved, a move usually means a new PERM with the new employer."}</KeepWhole></li>{" "}
            <li>
              Once it&apos;s approved, the priority date stays yours for a later employment-based petition. The
              exception is a revocation by USCIS for fraud or a willful misrepresentation, a revoked or invalidated
              labor certification, or a material error (8 CFR 204.5(e)).
            </li>{" "}
            <li>
              <KeepWhole>
                {"If the old employer withdraws the I-140 180 days or more after approval, it stays approved (8 " +
                  "CFR 205.1(a)(3)(iii)(C))."}
              </KeepWhole>
            </li>{" "}
            <li>
              <KeepWhole>
                {"An I-485 pending 180 days or more can move to a same or similar job (INA 204(j); 8 CFR 245.25)."}
              </KeepWhole>
            </li>{" "}
            <li>
              <KeepWhole>
                {"In H-1B status, you can start with the new employer on the later of two dates: when it files a " +
                  "nonfrivolous H-1B petition for you, or its requested start date (8 CFR 214.2(h)(2)(i)(H))."}
              </KeepWhole>
            </li>
          </ul>{" "}
          <p className="mt-3 text-base">
            <IntentLink href="/tools/job-change-check#exact-days" className="link">
              Check your own dates
            </IntentLink>
            , read{" "}
            <IntentLink href="/guides/three-180-day-clocks" className="link">
              the three 180-day clocks
            </IntentLink>
            , or see{" "}
            <IntentLink href="/tools/h1b-six-year-limit" className="link">
              <KeepWhole>{"how H-1B time past six years works"}</KeepWhole>
            </IntentLink>
            .
          </p>
        </section>
      ) : null}{" "}

      <DataProvenance datasets={["perm-cases", "entities", "perm-case-status"]} />
    </div>
  );
}
