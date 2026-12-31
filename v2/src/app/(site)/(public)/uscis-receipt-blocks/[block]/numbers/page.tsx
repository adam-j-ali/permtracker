/**
 * /uscis-receipt-blocks/IOE09366/numbers: every receipt number the sample checked in one block, each with the last
 * status the sample saw and its days, a short page at a time. Any receipt range of 7 to 12 characters has its list too
 * (convex/lib/receiptSlices.ts, Dec 16 2026): /uscis-receipt-blocks/IOE093661/numbers is a tenth of a block's. A range
 * wider than a block (up to a million numbers) keeps the table's own receipt order, its counts from its blocks' stored
 * counts, so no visit sorts or counts every one of its rows. A status group and a form narrow it and any column
 * orders it, all read by the database over the whole block (src/lib/blockNumbers.ts), all in the address
 * (?group=, ?form=, ?sort=, ?dir=, ?page=, ?per=, ?at=). Kept out of search engines, as the Privacy Policy's "Our
 * sample of USCIS cases" says; the block's own page carries its figures and stays found.
 */

import { CrumbData } from "@/components/seo/CrumbData";
import type { Metadata } from "next";
import Link from "next/link";
import { IntentLink } from "@/components/ui/intent-link";
import { notFound } from "next/navigation";

import { DataProvenance } from "@/components/data/DataProvenance";
import { choiceVariants } from "@/components/ui/choice";
import { KeepWhole } from "@/components/ui/keep-whole";
import { PhoneFold } from "@/components/ui/phone-fold";
import { ServerPager } from "@/components/ui/server-pager";
import { ReceiptCadenceLine } from "@/components/uscis/ReceiptCadenceLine";
import { BlockFollowForm } from "@/components/uscis/BlockFollowForm";
import { SampleCaseTable } from "@/components/uscis/SampleCaseTable";
import { blockNumbersFacets, blockNumbersHref, readBlockNumbersAsk, type BlockNumbersAsk, type BlockNumberSort } from "@/lib/blockNumbers";
import { getBlockCaseCounts, getBlockCases, getSampleMeta } from "@/lib/db/uscisSample";
import { formatAsOf } from "@/lib/dolFormat";
import { openGraphBase } from "@/lib/openGraphBase";
import { clampPage } from "@/lib/pageItems";
import { SEARCH_PATH } from "@/lib/search/address";
import { EMPTY_QUERY, searchToParams } from "@/lib/search/query";
import { RECEIVED_DAYS_ON } from "@/lib/search/receivedDays";
import { withSocialCard } from "@/lib/socialCard";
import { CASE_STATUS_FILL } from "@/lib/statusTone";
import { BLOCK_NUMBERS_PER, groupCounts, SAMPLE_GROUP_TINT, SAMPLE_GROUP_WORD } from "@/lib/uscisSample";
import { parseSlice } from "@convex/lib/receiptSlices";
import { CARD_TITLE, PAGE_TITLE, SECTION_TITLE } from "@/lib/pageTitle";
import { formatInt } from "@/lib/format";
import { PagePicture } from "@/components/ui/page-picture";

// Rendered per request: it reads its filters, order and page from the address. Declaring static params as well failed
// every request with DYNAMIC_SERVER_USAGE in production (query-pages-render-per-request.test.ts). Kept out of search
// engines, so a fresh render each visit costs little.

type Params = { block: string };
type Search = Record<string, string | string[] | undefined>;

export async function generateMetadata({ params }: { params: Promise<Params> }): Promise<Metadata> {
  const { block } = await params;
  const one = parseSlice(block)?.kind === "block";
  const title = one ? `Receipt Numbers Checked: USCIS Block ${block}` : `Receipt Numbers Checked Starting ${block}`;
  const description = one
    ? `Each receipt number we checked in USCIS receipt block ${block}, with the last status we saw and the day.`
    : `Each USCIS receipt number we checked that starts ${block}, with the last status we saw and the day.`;
  const path = `/uscis-receipt-blocks/${block}/numbers`;
  return withSocialCard(
    {
      title,
      description,
      alternates: { canonical: path },
      openGraph: { ...openGraphBase, title: `${title} | PERM Tracker`, description, url: path },
      robots: { index: false, follow: true },
    },
    "uscis-receipt-blocks",
  );
}

/** A filter's choice: a link to the list with it picked, from the first page. */
function Choice({ href, picked, children }: { href: string; picked: boolean; children: React.ReactNode }) {
  return (
    <IntentLink href={href} scroll={false} aria-current={picked ? "true" : undefined} className={choiceVariants({ on: picked })}>
      {children}
    </IntentLink>
  );
}

/** The block's receipts in the case search, newest received day first. */
const byReceivedDay = (block: string) =>
  `${SEARCH_PATH}?${searchToParams({ ...EMPTY_QUERY, programs: ["uscis"], blocks: [block], sort: "received-desc" })}`;

/** The pages a range wider than a block lists; its blocks list the rest. */
const WIDE_PAGES = 100;

export default async function BlockNumbersPage({ params, searchParams }: { params: Promise<Params>; searchParams: Promise<Search> }) {
  const { block } = await params;
  const slice = parseSlice(block);
  if (!slice) notFound();
  const read = readBlockNumbersAsk(await searchParams);
  // A range wider than a block lists in receipt order only: any other order would sort every one of its rows each visit.
  const wide = slice.kind === "wide";
  // It also takes no status or form there, and lists its first WIDE_PAGES pages: a filter or a deep page on up to a
  // million numbers walks them all in key order on every visit. Its blocks list the rest, with every filter.
  const asked: BlockNumbersAsk = wide ? { ...read, sort: "receipt", desc: false, group: null, form: null } : read;
  const isOne = slice.kind === "block";
  const noun = isOne ? "block" : "range";
  const where = isOne ? `in block ${block}` : `starting ${block}`;
  // The counts first, so the page is clamped before the list is read: no address can ask for a page past the end.
  const [meta, counts] = await Promise.all([getSampleMeta(), getBlockCaseCounts(block)]);
  const facets = blockNumbersFacets(counts, asked);
  const fullCount = Math.max(1, Math.ceil(facets.total / asked.per));
  const pageCount = wide ? Math.min(WIDE_PAGES, fullCount) : fullCount;
  const page = clampPage(asked.page, pageCount);
  const ask: BlockNumbersAsk = { ...asked, page };
  const rows = await getBlockCases(block, ask);
  const cutShort = wide && fullCount > WIDE_PAGES;
  const href = (change: Partial<BlockNumbersAsk>) => blockNumbersHref(block, ask, change);
  const mark = ask.at && ask.at.startsWith(block) ? ask.at : undefined;
  const narrowed = Boolean(ask.group || ask.form);
  // The picked choice stays on offer even when the other filter leaves it nothing, so it can be seen and cleared.
  const groups = ask.group && !facets.groups.some((g) => g.grp === ask.group) ? [...facets.groups, { grp: ask.group, n: 0 }] : facets.groups;
  const forms = ask.form && !facets.forms.some((f) => f.form === ask.form) ? [...facets.forms, { form: ask.form, n: 0 }] : facets.forms;

  const formChoices = (
                <ul className="mt-2 flex flex-wrap gap-2">
                  <li>
                    {" "}
                    <Choice href={href({ form: null })} picked={!ask.form}>
                      Every form
                    </Choice>
                  </li>
                  {forms.map((f) => (
                    <li key={f.form}>
                      {" "}
                      <Choice href={href({ form: f.form })} picked={ask.form === f.form}>
                        <KeepWhole>{f.form}</KeepWhole> <span className="font-mono tabular-nums">{formatInt(f.n)}</span>
                      </Choice>
                    </li>
                  ))}
                </ul>
  );

  // What the list is, said under it: the filters and pages come first.
  const about = (
    <p className="mt-4 max-w-2xl text-lg leading-relaxed text-muted-foreground">
      Each number we have checked, with the last status we saw
      {meta ? ` (as of ${formatAsOf(meta.as_of)})` : ""}. USCIS may have moved a case since, and its own
      page has today&apos;s status.
    </p>
  );

  return (
    <div className="mx-auto w-full max-w-7xl px-4 pb-12 sm:px-6 sm:pb-16">
      <div className="pt-10 sm:pt-12" />
      <CrumbData path={`/uscis-receipt-blocks/${block}/numbers`} name="Receipt numbers checked" />{" "}
      <p className="text-base">
        <IntentLink href={`/uscis-receipt-blocks/${block}`} className="link inline-flex min-h-11 items-center">
          {/* One span, so the link's flex row keeps the space between the two. */}
          <span>
            {isOne ? "Block" : "Receipts starting"} <span className="font-mono">{block}</span>
          </span>
        </IntentLink>
      </p>{" "}
      <header className="mt-3">
        <PagePicture name="queue" />{" "}
        <h1 className={PAGE_TITLE}>
          {isOne ? "Receipt numbers checked in block" : "Receipt numbers checked that start"} <span className="font-mono">{block}</span>
        </h1>{" "}
      </header>{" "}
      {facets.all === 0 ? (
        <div className="mt-8 max-w-2xl border-2 border-border bg-card p-5 text-base leading-relaxed">
          <p>
            {meta
              ? `We haven't checked a number in this ${noun} yet.`
              : "The sample's first numbers aren't in yet."}{" "}
            <Link href={`/uscis-receipt-blocks/${block}`} className="link">
              {isOne ? "See block" : "See the receipts starting"} {block}
            </Link>
            .
          </p>{" "}
          {about}
        </div>
      ) : (
        <section className="mt-4" aria-labelledby="numbers-title">
          <h2 id="numbers-title" className={SECTION_TITLE}>
            {`${formatInt(facets.all)} numbers checked`}
          </h2>{" "}
          {wide ? (
            <p className="mt-4 max-w-3xl text-base leading-relaxed text-soft" data-answer="">
              {cutShort
                ? `In receipt order, the first ${formatInt(WIDE_PAGES * ask.per)}. To pick a status or a form, or to see the rest, open one of its blocks.`
                : "In receipt order. To pick a status or a form, open one of its blocks."}
            </p>
          ) : (
          <div className="mt-4 space-y-4">
            <nav aria-label="Status" data-answer="">
              <h3 className="text-base font-semibold">Last status we saw</h3>{" "}
              <ul className="mt-2 flex flex-wrap gap-2">
                <li>
                  {" "}
                  <Choice href={href({ group: null })} picked={!ask.group}>
                    Any status <span className="font-mono tabular-nums">{formatInt(groups.reduce((n, g) => n + g.n, 0))}</span>
                  </Choice>
                </li>
                {groups.map((g) => (
                  <li key={g.grp}>
                    {" "}
                    <Choice href={href({ group: g.grp })} picked={ask.group === g.grp}>
                      <span aria-hidden="true" className={`inline-block size-3 shrink-0 border border-foreground ${CASE_STATUS_FILL[SAMPLE_GROUP_TINT[g.grp] ?? "flat"]}`} />
                      {SAMPLE_GROUP_WORD[g.grp] ?? g.grp} <span className="font-mono tabular-nums">{formatInt(g.n)}</span>
                    </Choice>
                  </li>
                ))}
              </ul>
            </nav>{" "}
            {forms.length > 1 || ask.form ? (
              <nav aria-label="Form">
                {/* A block holds two dozen forms: a phone folds them, unless one is picked. */}
                {ask.form ? (
                  <>
                    <h3 className="text-base font-semibold">Form</h3>{" "}
                    {formChoices}
                  </>
                ) : (
                  <PhoneFold title={<h3 className="text-base font-semibold">Form</h3>}>
                    {formChoices}
                  </PhoneFold>
                )}
              </nav>
            ) : null}
          </div>
          )}{" "}
          {facets.total === 0 ? (
            <p className="mt-6 text-base">
              {`No number in this ${noun} matches these choices.`}{" "}
              <Link href={href({ group: null, form: null })} className="link">
                {`Show every number in the ${noun}`}
              </Link>
              .
            </p>
          ) : (
            <>
              {narrowed ? (
                <p className="mt-6 text-base">
                  {`${formatInt(facets.total)} of ${formatInt(facets.all)} numbers match these choices.`}{" "}
                  <Link href={href({ group: null, form: null })} className="link">
                    Clear the filters
                  </Link>
                </p>
              ) : null}{" "}
              <ServerPager
                page={page}
                pageCount={pageCount}
                total={facets.total}
                per={ask.per}
                perOptions={BLOCK_NUMBERS_PER}
                href={(p, n) => href({ page: p, per: n })}
                noun="numbers"
                label={`Pages of the numbers ${where}, above the list`}
              />{" "}
              <SampleCaseTable
                rows={rows}
                label={`Receipt numbers checked ${where}, page ${page}`}
                mark={mark}
                sort={
                  wide
                    ? undefined
                    : {
                        by: ask.sort,
                        desc: ask.desc,
                        href: (key, desc) => href({ sort: key as BlockNumberSort, desc }),
                        label: `Order of the numbers ${where}`,
                      }
                }
              />{" "}
              <ServerPager
                page={page}
                pageCount={pageCount}
                total={facets.total}
                per={ask.per}
                perOptions={BLOCK_NUMBERS_PER}
                href={(p, n) => href({ page: p, per: n })}
                noun="numbers"
                label={`Pages of the numbers ${where}`}
              />{" "}
              {ask.group ? null : (
                <p className="mt-4 text-base">
                  On this page:{" "}
                  {groupCounts(rows).map((c, i) => (
                    <span key={c.grp}>
                      {i ? ", " : ""}
                      {c.n.toLocaleString("en-US")} {(SAMPLE_GROUP_WORD[c.grp] ?? c.grp).toLowerCase()}
                    </span>
                  ))}
                  .
                </p>
              )}{" "}
              <p className="mt-4 max-w-2xl text-base leading-relaxed">
                Each day below is when we saw that status, never the day the case was filed.
              </p>{" "}
              {isOne && RECEIVED_DAYS_ON ? (
                <p className="mt-4 max-w-2xl text-base leading-relaxed">
                  <Link href={byReceivedDay(block)} className="link">
                    See this block by the day USCIS received each case
                  </Link>
                  , where its page gave one.
                </p>
              ) : null}{" "}
              <ReceiptCadenceLine className="mt-4 max-w-2xl text-base leading-relaxed" />
            </>
          )}{" "}
          {about}
        </section>
      )}{" "}
      {/* The same follow as the block's own page. A wider range has no follow. */}
      {isOne ? (
        <section className="mt-10 max-w-2xl border-2 border-border bg-card p-5 print:hidden">
          <h2 className={CARD_TITLE}>{`Follow ${block}`}</h2>{" "}
          <div className="mt-2">
            <BlockFollowForm block={block} source="uscis-block-numbers" />
          </div>
        </section>
      ) : null}{" "}
      <DataProvenance datasets={["uscis-sample"]} className="mt-10" />
    </div>
  );
}
