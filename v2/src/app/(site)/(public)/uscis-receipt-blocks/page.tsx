/**
 * /uscis-receipt-blocks: "which receipt block is USCIS processing?" (Batch 3). A receipt or block typed in opens that
 * block's page; below, where approvals stop in the sample for each common form, one chart of the approved share by
 * block, every block with cases as a crawlable link, then how to read it and how the sample is drawn. Every figure is
 * the sample's and dated; the receipt numbers behind it never show.
 */

import type { Metadata } from "next";
import Link from "next/link";
import { Fragment } from "react";

import { DataProvenance } from "@/components/data/DataProvenance";
import { FigurePlate } from "@/components/tools/FigurePlate";
import { BlockApprovalChart } from "@/components/uscis/BlockApprovalChart";
import { BlockMixBar } from "@/components/uscis/BlockMixBar";
import { BlockSearch } from "@/components/uscis/BlockSearch";
import { MonthTable } from "@/components/uscis/MonthTable";
import { KeepWhole, keepWhole } from "@/components/ui/keep-whole";
import { ListPages } from "@/components/ui/list-pages";
import { CaveatBox } from "@/components/ui/note";
import { andList } from "@/lib/describe";
import { getBlockMixes, getMixBlockTotals, getSampleBlocks, getSampleDayMoves, getSampleIssued, getSampleMeta, getSampleReached } from "@/lib/db/uscisSample";
import { formatShareOf } from "@/lib/format";
import { softFail } from "@/lib/softRead";
import { formatAsOf, formatMonthDay, formatWeekdayDay } from "@/lib/dolFormat";
import { openGraphBase } from "@/lib/openGraphBase";
import { withSocialCard } from "@/lib/socialCard";
import { BlockFollowForm } from "@/components/uscis/BlockFollowForm";
import { ReachedMonthCard } from "@/components/uscis/ReachedMonthCard";
import { issuedWeek } from "@/lib/uscisIssued";
import { blockCoverage, blockForms, blocksInMonth, blockStatusMix, chartSeries, dayMoves, decidedThrough, PAPER_BLOCK_INDEX_MIN, parseBlock, receiptBlocksFaq, type SampleReachedDoc, topForms } from "@/lib/uscisSample";
import { FaqList } from "@/components/tools/FaqList";
import { getFAQPageSchema } from "@/lib/structuredData";
import { JsonLdScript } from "@/components/seo/JsonLdScript";
import { SITE_URL } from "@/lib/constants/site";
import { datasetSchemaFor } from "@/lib/datasetSchema";
import { RECEIPT_PREFIXES } from "@/lib/uscis/receipt";

const TITLE = "USCIS Receipt Blocks: Where Approvals Are Now";
const DESCRIPTION =
  "Type your receipt number or block to see how cases near yours are moving: the share approved in each block, from receipt numbers checked on USCIS's page.";
const PATH = "/uscis-receipt-blocks";

export const metadata: Metadata = withSocialCard(
  {
    title: TITLE,
    description: DESCRIPTION,
    alternates: { canonical: PATH },
    openGraph: { ...openGraphBase, title: `${TITLE} | PERM Tracker`, description: DESCRIPTION, url: PATH },
  },
  "uscis-receipt-blocks",
);

// The sample loads nightly; an hour's window keeps the page current within the morning.
export const revalidate = 3600;

const int = (n: number) => n.toLocaleString("en-US");
/** The blocks the day's moves name; the rest are counted in one line. */
const MOVED_BLOCKS_SHOWN = 30;
const pct = (x: number) => `${Math.round(x * 100)}%`;

const NOW_FORMS = [
  { form: "I-485", name: "I-485, green card" },
  { form: "I-765", name: "I-765, work permit" },
  { form: "I-131", name: "I-131, travel document" },
  { form: "I-130", name: "I-130, family petition" },
] as const;

export default async function UscisReceiptBlocksPage() {
  const [meta, doc, issuedRuns] = await Promise.all([getSampleMeta(), getSampleBlocks(), getSampleIssued()]);
  const issued = issuedWeek(issuedRuns);
  // The blocks the census checked one number at a time, newest first: the ones people pass around as a picture.
  const whole = doc ? Object.keys(doc.by_block).filter((b) => blockCoverage(doc.by_block[b]).every).sort().reverse() : [];
  const mixes = whole.length ? await getBlockMixes(whole).catch(softFail<Awaited<ReturnType<typeof getBlockMixes>>>("getBlockMixes", {})) : {};
  const counted = whole
    .map((block) => ({ block, mix: blockStatusMix(Object.values(mixes[block] ?? {}).flat()) }))
    .filter((b) => b.mix.total > 0);
  const forms = doc ? topForms(doc, 5) : [];
  const series = doc ? chartSeries(doc, forms) : [];
  const held = doc
    ? Object.keys(doc.by_block)
        .sort()
        .map((block) => ({ block, forms: blockForms(doc.by_block[block] ?? {}) }))
        .filter((b) => b.forms.length > 0)
    : [];
  const i485 = series.find((s) => s.form === "I-485");
  // Paper filings' blocks (Nov 29 2026), by center and newest first, once enough of a block's cases are checked that
  // its page goes to search engines. A failed read leaves the list out.
  const paperTotals = await getMixBlockTotals().catch(softFail<Record<string, number>>("getMixBlockTotals", {}));
  const paperBlocks = Object.keys(paperTotals)
    .filter((b) => {
      const series = parseBlock(b)?.series;
      return series !== undefined && series !== "online" && (paperTotals[b] ?? 0) >= PAPER_BLOCK_INDEX_MIN;
    })
    .sort((a, b) => a.slice(0, 3).localeCompare(b.slice(0, 3)) || b.localeCompare(a))
    .map((block) => ({ block, total: paperTotals[block] ?? 0, office: RECEIPT_PREFIXES[block.slice(0, 3)]?.name ?? block.slice(0, 3) }));
  const reachedDoc = await getSampleReached().catch(softFail<SampleReachedDoc | null>("getSampleReached", null));
  const movesDoc = await getSampleDayMoves().catch(softFail<Awaited<ReturnType<typeof getSampleDayMoves>>>("getSampleDayMoves", null));
  const movedOn = movesDoc && movesDoc.total > 0 ? formatWeekdayDay(movesDoc.day) : null;
  const moved = movedOn && movesDoc ? dayMoves(movesDoc.blocks) : null;
  // The page is past its markup budget already (1.53 MB live, Dec 1 2026): the most-moved blocks are named, the rest counted.
  const movedShown = moved ? moved.rows.slice(0, MOVED_BLOCKS_SHOWN) : [];
  const movedRest = moved && movesDoc
    ? { blocks: moved.rows.length - movedShown.length + movesDoc.more, cases: movesDoc.total - movedShown.reduce((n, r) => n + r.moves, 0) }
    : { blocks: 0, cases: 0 };
  // By the month cases were filed (scripts/ingest_uscis_sample.py reached_by_month), newest first: every case counted,
  // decided or not, placed by where its receipt number falls among the received dates around it.
  const monthSeries = reachedDoc
    ? Object.keys(reachedDoc.forms).map((form) => ({
        form,
        rows: [...(reachedDoc.forms[form] ?? [])]
          .filter((r) => r.approved !== undefined)
          .sort((x, y) => y.month.localeCompare(x.month))
          .map((r) => ({
            month: r.month,
            counted: r.counted,
            approved: r.approved ?? 0,
            low: r.approved_low ?? 0,
            high: r.approved_high ?? 0,
            closed: r.closed ?? 0,
            waiting: r.waiting ?? 0,
          })),
      })).filter((s) => s.rows.length > 0)
    : [];

  // How far USCIS has got with each form, by the month its cases were received (decidedThrough): the answer to "which
  // month is USCIS on", the first thing under the search box.
  const reachedForms = reachedDoc
    ? NOW_FORMS.flatMap(({ form, name }) => {
        const r = decidedThrough(reachedDoc, form);
        return r ? [{ form, name, ...r, blocks: doc ? blocksInMonth(doc, r.reached.month) : null }] : [];
      })
    : [];

  // The page's questions in words, from the I-485 card's own figures (receiptBlocksFaq), shown and given as FAQPage data.
  const i485Reached = reachedForms.find((r) => r.form === "I-485") ?? null;
  const faqs = receiptBlocksFaq(i485Reached ? { reached: i485Reached.reached, blocks: i485Reached.blocks } : null, meta?.as_of ?? "");

  const dataset = meta
    ? datasetSchemaFor(SITE_URL, ["uscis-sample"], {
        name: "Case statuses in USCIS receipt blocks",
        description: DESCRIPTION,
        url: `${SITE_URL}${PATH}`,
        ...(/^\d{4}-\d{2}-\d{2}$/.test(meta.as_of) ? { dateModified: meta.as_of } : {}),
        variableMeasured: ["USCIS case status", "USCIS form", "USCIS receipt block"],
      })
    : null;

  return (
    <div className="mx-auto w-full max-w-7xl px-4 pb-12 sm:px-6 sm:pb-16">
      {dataset ? <JsonLdScript schema={dataset} /> : null}
      <JsonLdScript schema={getFAQPageSchema(faqs)} />
      <div className="pt-10 sm:pt-12" />
      <header>
        <h1 className="font-heading text-4xl font-bold leading-tight sm:text-5xl">
          USCIS receipt blocks: where approvals are now
        </h1>{" "}
        <p className="mt-4 max-w-2xl text-lg leading-relaxed text-muted-foreground">
          Type your receipt number or its block to see how cases filed near yours are moving.
        </p>{" "}
        <p className="mt-3 max-w-2xl text-base leading-relaxed text-muted-foreground">
          Each figure comes from a spread of receipt numbers we check on USCIS&apos;s own Case Status page.
        </p>
      </header>

      <div className="mt-8 border-2 border-border bg-tint p-5 shadow-hard sm:p-6">
        <BlockSearch />
      </div>

      {!doc || !meta ? (
        <p className="mt-8 max-w-2xl border-2 border-border bg-card p-5 text-base leading-relaxed">
          The sample&apos;s first figures load overnight. Until then, check your own case on{" "}
          <Link href="/uscis-case-status" className="link">
            the USCIS case status page
          </Link>
          .
        </p>
      ) : (
        <>
          {reachedForms.length > 0 ? (
            <section className="mt-10" aria-labelledby="reached-title">
              <h2 id="reached-title" className="font-heading text-2xl font-bold">
                Which receipt month USCIS has reached
              </h2>{" "}
              <p className="mt-2 max-w-2xl text-base leading-relaxed text-muted-foreground">
                {`The newest month whose cases are at least half decided, for cases filed online, ${formatAsOf(reachedDoc!.as_of)}. Field offices and service centers move at their own pace, so it isn't your place in a line.`}
              </p>{" "}
              <div className="mt-4 grid grid-cols-1 gap-4 [&>*]:min-w-0 sm:grid-cols-2 lg:grid-cols-4">
                {reachedForms.map((r) => (
                  <ReachedMonthCard key={r.form} form={r.form} name={r.name} reached={r.reached} next={r.next} blocks={r.blocks} />
                ))}
              </div>
            </section>
          ) : null}

          <section className="mt-10" aria-labelledby="now-title">
            <h2 id="now-title" className="font-heading text-2xl font-bold">
              Where the sample sees approvals, {formatAsOf(meta.as_of)}
            </h2>{" "}
            <div
              className={`mt-4 grid grid-cols-1 gap-4 [&>*]:min-w-0 ${issued ? "sm:grid-cols-2 lg:grid-cols-4" : "sm:grid-cols-3"}`}
            >
              <div className="border-2 border-border bg-card p-5">
                <p className="text-sm font-bold text-muted-foreground">
                  <KeepWhole>{"I-485 approvals seen up to block"}</KeepWhole>
                </p>{" "}
                <p className="mt-2 font-mono text-4xl font-bold leading-none">{i485?.stopAfter ?? "none yet"}</p>{" "}
                <p className="mt-2 text-base">The newest block where the sample saw an approved green card application.</p>
              </div>{" "}
              <div className="border-2 border-border bg-card p-5">
                <p className="text-sm font-bold text-muted-foreground">Cases in the sample</p>{" "}
                <p className="mt-2 font-heading text-4xl font-bold leading-none tabular-nums">{int(meta.cases)}</p>{" "}
                <p className="mt-2 text-base">Every form, online and paper filings.</p>
              </div>{" "}
              <div className="border-2 border-border bg-card p-5">
                <p className="text-sm font-bold text-muted-foreground">Online blocks with cases</p>{" "}
                <p className="mt-2 font-heading text-4xl font-bold leading-none tabular-nums">{int(held.length)}</p>{" "}
                <p className="mt-2 text-base">Each block is 100,000 online (IOE) receipt numbers.</p>
              </div>
              {issued ? (
                <div className="border-2 border-border bg-card p-5">
                  <p className="text-sm font-bold text-muted-foreground">Online receipts issued a day</p>{" "}
                  <p className="mt-2 font-heading text-4xl font-bold leading-none tabular-nums">{int(issued.perDay)}</p>{" "}
                  <p className="mt-2 text-base">
                    <KeepWhole>
                      {`New online (IOE) receipt numbers USCIS issued in the week to ${formatMonthDay(issued.to)}${
                        issued.forms.length ? `, most for the ${andList(issued.forms.map((f) => f.form))}` : ""
                      }.`}
                    </KeepWhole>
                  </p>
                </div>
              ) : null}
            </div>
          </section>

          {moved && movesDoc ? (
            <section className="mt-12" aria-labelledby="moved-title">
              <h2 id="moved-title" className="font-heading text-2xl font-bold">
                What moved on {movedOn}
              </h2>{" "}
              <p className="mt-2 max-w-2xl text-base leading-relaxed text-muted-foreground">
                {`The sample saw ${int(movesDoc.total)} cases change status that day, in ${int(moved.rows.length + movesDoc.more)} blocks. Each bar shows what they changed to.`}
              </p>{" "}
              <div className="mt-4 max-w-3xl">
                <BlockMixBar mix={moved.mix} label={`Every case the sample saw change status on ${movedOn}`} />
              </div>{" "}
              <ul id="moved-blocks" className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 [&>*]:min-w-0">
                {movedShown.map(({ block, moves, mix, lead }) => (
                  <li key={block} className="flex flex-col gap-1">
                    {" "}
                    <Link href={`/uscis-receipt-blocks/${block}`} className="blk-row flex-1">
                      <span className="blk-id">{block}</span>{" "}
                      <span className="blk-meta">{`${int(moves)} changed, ${lead}`}</span>
                    </Link>{" "}
                    <BlockMixBar mix={mix} label={`${block}: the ${int(moves)} cases that changed status`} size="sm" />
                  </li>
                ))}
              </ul>{" "}
              <ListPages listId="moved-blocks" total={movedShown.length} perPage={15} phonePerPage={10} noun="blocks" />
              {movedRest.blocks > 0 ? (
                <p className="mt-2 text-base text-muted-foreground">
                  {`The other ${int(movedRest.blocks)} ${movedRest.blocks === 1 ? "block" : "blocks"} had ${int(movedRest.cases)} ${movedRest.cases === 1 ? "change" : "changes"} between them. Each block's page shows its own.`}
                </p>
              ) : null}{" "}
              <div className="mt-6 max-w-2xl border-2 border-border bg-card p-5">
                <h3 className="font-heading text-lg font-bold">Get this list each day</h3>{" "}
                <div className="mt-2">
                  <BlockFollowForm daily source="blocks-moved" />
                </div>
              </div>
            </section>
          ) : null}

          {counted.length ? (
            <section className="mt-12" aria-labelledby="whole-title">
              <h2 id="whole-title" className="font-heading text-2xl font-bold">
                Blocks with every number checked
              </h2>{" "}
              <p className="mt-2 max-w-2xl text-base leading-relaxed text-muted-foreground">
                Each of these blocks had all 100,000 receipt numbers checked, one at a time, so its figures count every
                case in it. Open one for its full card.
              </p>{" "}
              <ul className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 [&>*]:min-w-0">
                {counted.map(({ block, mix }) => {
                  const approved = mix.groups.find((g) => g.key === "approved");
                  const waiting = mix.groups.find((g) => g.key === "waiting");
                  return (
                    <Fragment key={block}>
                    <li>
                      <Link
                        href={`/uscis-receipt-blocks/${block}`}
                        className="blk-card"
                      >
                        <span className="flex items-baseline justify-between gap-3">
                          <span className="blk-id-lg">{block}</span>{" "}
                          <span className="blk-n">{int(mix.total)} cases</span>
                        </span>{" "}
                        <span className="mt-3 block">
                          <BlockMixBar mix={mix} label={`The cases in ${block} by status`} size="sm" />
                        </span>{" "}
                        <span className="mt-2 block text-sm">
                          {approved ? `${formatShareOf(approved.n, mix.total)} approved` : "None approved yet"}
                          {waiting ? `, ${formatShareOf(waiting.n, mix.total)} waiting` : ""}
                        </span>
                      </Link>
                    </li>{" "}
                    </Fragment>
                  );
                })}
              </ul>
            </section>
          ) : null}

          <section className="mt-12 max-w-2xl border-2 border-border bg-card p-5" aria-labelledby="follow-title">
            <h2 id="follow-title" className="font-heading text-xl font-bold">
              Email me when a block moves
            </h2>{" "}
            <div className="mt-2">
              <BlockFollowForm source="uscis-receipt-blocks" />
            </div>
          </section>
          <section className="mt-12" aria-label="Approved share by block" data-embed="uscis-receipt-blocks">
            <FigurePlate
              title="Share approved in each receipt block"
              subject={`Sampled cases of one form, ${formatAsOf(meta.as_of)}`}
              caption="Each dot is the share of the block's sampled cases USCIS shows as approved. Its line is the 95% margin: a block with few sampled cases has a long one."
              source="Receipt numbers we check on USCIS's Case Status page, each counted at its newest status."
            >
              <BlockApprovalChart series={series} />
            </FigurePlate>
          </section>

          {monthSeries.length ? (
            <section className="mt-12" aria-labelledby="months-title">
              <h2 id="months-title" className="font-heading text-2xl font-bold">
                By the month a case was filed
              </h2>{" "}
              <p className="mt-2 max-w-2xl text-base leading-relaxed text-muted-foreground">
                Every online case we checked, by the month it was filed, at its newest status. A decided case&apos;s
                page shows only the day of the decision, so each case is placed by where its receipt number falls among
                the received dates of the cases around it. A month&apos;s share approved climbs as the month ages.
              </p>{" "}
              <div className="mt-4">
                <MonthTable series={monthSeries} />
              </div>
            </section>
          ) : null}

          <section className="mt-12" aria-labelledby="all-title">
            <h2 id="all-title" className="font-heading text-2xl font-bold">
              Every block with cases
            </h2>{" "}
            <ul id="blocks" className="mt-4 grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3 [&>*]:min-w-0">
              {held.map(({ block, forms: f }) => {
                const total = f.reduce((n, x) => n + x.counted, 0);
                const top = f.find((x) => x.form === "I-485") ?? f[0]!;
                return (
                  <li key={block}>
                    {" "}
                    <Link
                      href={`/uscis-receipt-blocks/${block}`}
                      className="blk-row"
                    >
                      <span className="blk-id">{block}</span>{" "}
                      <span className="blk-meta">
                        {int(total)} cases, {keepWhole(top.form)} {pct(top.approved.share)} approved
                      </span>
                    </Link>
                  </li>
                );
              })}
            </ul>{" "}
            <ListPages listId="blocks" total={held.length} perPage={60} phonePerPage={25} noun="blocks" />
          </section>

          {paperBlocks.length ? (
            <section className="mt-12" aria-labelledby="paper-title">
              <h2 id="paper-title" className="font-heading text-2xl font-bold">
                Paper filings&apos; blocks
              </h2>{" "}
              <p className="mt-2 max-w-2xl text-base leading-relaxed text-muted-foreground">
                A paper receipt&apos;s block is 10,000 numbers from one service center&apos;s count for a fiscal year.
                Each shows the cases we&apos;ve checked in it so far.
              </p>{" "}
              <ul id="paper-blocks" className="mt-4 grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3 [&>*]:min-w-0">
                {paperBlocks.map(({ block, total, office }) => (
                  <li key={block}>
                    {" "}
                    <Link
                      href={`/uscis-receipt-blocks/${block}`}
                      className="blk-row"
                    >
                      <span className="blk-id">{block}</span>{" "}
                      <span className="blk-meta-r">{`${office}, ${int(total)} cases checked`}</span>
                    </Link>
                  </li>
                ))}
              </ul>{" "}
              <ListPages listId="paper-blocks" total={paperBlocks.length} perPage={60} phonePerPage={25} noun="blocks" />
            </section>
          ) : null}
        </>
      )}

      <section className="mt-12 max-w-3xl" aria-labelledby="read-title">
        <h2 id="read-title" className="font-heading text-2xl font-bold">
          How to read a block
        </h2>{" "}
        <CaveatBox className="mt-4">
          <ul className="list-disc space-y-2 pl-5 text-base leading-relaxed">
            <li>
              An online block is 100,000 receipt numbers in a row, named by its first eight characters (IOE09366). A
              paper filing&apos;s block is 10,000 numbers from one service center&apos;s count for a fiscal year, named by
              its first nine (EAC359021). USCIS doesn&apos;t say what a paper receipt&apos;s digits mean, so that&apos;s our
              reading of the numbers we&apos;ve checked.
            </li>{" "}
            <li>
              These are samples. A block with 20 sampled cases of a form can be off by 20 points, which is why every share
              shows its margin and its count.
            </li>{" "}
            <li>
              USCIS doesn&apos;t decide strictly in receipt order. Field offices, interviews and evidence requests move
              cases at different speeds, so a later block can show approvals before an earlier one.
            </li>{" "}
            <li>
              Your own case&apos;s status is on USCIS&apos;s Case Status page. This page shows how cases near yours are
              moving, never your case itself.
            </li>
          </ul>
        </CaveatBox>
      </section>

      <section className="mt-12 max-w-3xl" aria-labelledby="faq-title">
        <h2 id="faq-title" className="font-heading text-2xl font-bold">
          Questions people ask
        </h2>{" "}
        <div className="mt-4">
          <FaqList items={faqs} />
        </div>
      </section>

      <section className="mt-12 max-w-3xl" aria-labelledby="method-title">
        <h2 id="method-title" className="font-heading text-2xl font-bold">
          How the sample works
        </h2>{" "}
        <p className="mt-3 text-base leading-relaxed">
          Each day we check a spread of receipt numbers on USCIS&apos;s public Case Status page and record the status it
          shows. The numbers are drawn at random across each month&apos;s range, with extra draws in the blocks people ask
          about, and a pending case from that draw is checked again each week to see it move. The newest numbers are also
          checked one by one, and those keep the status they had on the day they were read. A number counts once, at its
          newest status. Shares are weighted to the size of each range, and each comes with a 95% margin from the number of
          cases behind it. A receipt number typed into the lookup joins the numbers our sample checks each week, with the
          numbers around it, and is counted apart from the sample&apos;s random draw. We publish totals from this sample
          and, on each receipt block&apos;s page, the receipt numbers we checked, with the last status we saw for each and
          the day we saw it. Those pages are kept out of search engines.
        </p>{" "}
        <p className="mt-3 text-base leading-relaxed">
          Every day we also check each online block up to the newest number USCIS has given out. The cases found between
          two of those checks got their numbers in between, so dividing them by the hours between the checks gives the
          receipts issued a day. We add up a full week of checks first, because nights and weekends are quiet and one
          check alone would mislead.
        </p>{" "}
        <DataProvenance datasets={["uscis-sample"]} className="mt-6" />
      </section>
    </div>
  );
}
