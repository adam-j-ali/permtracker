/**
 * /uscis-receipt-blocks: the USCIS board (U1 stage 4), "which receipt block is USCIS processing?" (Batch 3). A
 * receipt or block typed in opens that block's page. Below, in the boards' order: where USCIS is now (the newest
 * receipt month at least half decided, per form, and where approvals stop), what moved on the newest whole day with
 * the time it was counted, every receipt month as a bar (by month or quarter, against the period before or a year
 * earlier, opening to its blocks and its own page), how long half a month's cases took, then the blocks: those
 * counted whole, the approval chart, every block with cases as a crawlable link and the paper filings' blocks; then how
 * to read it and how the sample is drawn.
 *
 * On the step pages' one layout (src/components/board/step/StepPage.tsx, Dec 2 2026): your case (the block search),
 * right now (the reached months and where approvals stop), the pick (the receipt months: one form by month, quarter or
 * fiscal year, against the period before or a year earlier), the pictures (what moved, how long, the blocks), then how
 * to read it, the questions and the sources folded at the foot. The shared day-by-day pick waits for a record of the
 * sample's decisions by USCIS's own day: its moves are dated by the day our check saw them (uscis_sample_events).
 *
 * ONE RECORD FOR THE MONTHS. The cards, the bars, the month table, the wait and the words read the sample's months
 * (perm_docs 'uscis_sample_months'), the document each form's month pages show (/uscis-processing-times/[form]/[month]),
 * so the board and those pages agree (src/lib/uscisBoard.ts). Every figure is the sample's and dated; no receipt
 * number shows here (the Privacy Policy, "Our sample of USCIS cases": each block's own page lists its checked numbers).
 */

import { I130CategoryNote } from "@/components/uscis/I130Categories";
import { LinePicture } from "@/components/tools/LinePicture";
import { CsvLink } from "@/components/ui/csv-link";
import type { Metadata } from "next";
import Link from "next/link";
import { Fragment } from "react";
import { TimerIcon } from "@phosphor-icons/react/ssr";

import { ReceiptMonths } from "@/components/board/uscis/ReceiptMonths";
import { DataProvenance } from "@/components/data/DataProvenance";
import { SectionFold } from "@/components/ui/section-fold";
import { FinePrint } from "@/components/data/FinePrint";
import { Figure, FigureRow } from "@/components/data/FigureRow";
import { StepPage } from "@/components/board/step/StepPage";
import { FigurePlate } from "@/components/tools/FigurePlate";
import { BlockApprovalChart } from "@/components/uscis/BlockApprovalChart";
import { ChartTips } from "@/components/data/ChartTips";
import { BlockMixBar } from "@/components/uscis/BlockMixBar";
import { BlockSearch } from "@/components/uscis/BlockSearch";
import { KeepWhole, keepWhole } from "@/components/ui/keep-whole";
import { ListPages } from "@/components/ui/list-pages";
import { CaveatBox } from "@/components/ui/note";
import { andList } from "@/lib/describe";
import {
  getBlockMixes,
  getMixBlockTotals,
  getSampleBlocks,
  getSampleDayMoves,
  getSampleIssued,
  getSampleMeta,
  getSampleMonths,
} from "@/lib/db/uscisSample";
import { softFail } from "@/lib/softRead";
import { formatAsOf, formatMonthDay, formatWeekdayDay } from "@/lib/dolFormat";
import { openGraphBase } from "@/lib/openGraphBase";
import { withSocialCard } from "@/lib/socialCard";
import { BlockFollowForm } from "@/components/uscis/BlockFollowForm";
import { MonthFollowForm } from "@/components/uscis/MonthFollowForm";
import { api } from "@convex/_generated/api";
import { followableMonths, isMonthForm } from "@convex/lib/monthAlerts";
import { queryStatic } from "@/lib/convexStatic";
import { BlockLinkList, type BlockLinkRow } from "@/components/uscis/BlockLinkList";
import { WholeBlockCards, type WholeBlockRow } from "@/components/uscis/WholeBlockCards";
import { ReachedMonthCard } from "@/components/uscis/ReachedMonthCard";
import { checkedLabel, easternDay } from "@/lib/time";
import { BOARD_FORMS, formView, monthLines, monthsCsv, monthWait, monthWaitText, NOW_FORMS, packBlocks, packForm, type FormView } from "@/lib/uscisBoard";
import { FORM_PAGES } from "@/lib/uscisForms";
import { issuedWeek } from "@/lib/uscisIssued";
import { formMonthPath, mixNote } from "@/lib/uscisMonthShare";
import { openedMonths } from "@/lib/uscisMonthBars";
import { blockCoverage, blockForms, blocksInMonth, blockStatusMix, chartSeries, dayMoves, mixCounts, PAPER_BLOCK_INDEX_MIN, parseBlock, receiptBlocksFaq, type SampleMonthsDoc, topForms } from "@/lib/uscisSample";
import { monthYear } from "@convex/lib/months";
import { FaqList } from "@/components/tools/FaqList";
import { getFAQPageSchema } from "@/lib/structuredData";
import { JsonLdScript } from "@/components/seo/JsonLdScript";
import { ShareLine } from "@/components/updates/ShareLine";
import { SITE_URL } from "@/lib/constants/site";
import { datasetSchemaFor } from "@/lib/datasetSchema";
import { RECEIPT_PREFIXES } from "@/lib/uscis/receipt";
import { formatInt, formatWholeShare } from "@/lib/format";
import { CARD_TITLE } from "@/lib/pageTitle";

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

/** The blocks the day's moves name; the rest are counted in one line. */
const MOVED_BLOCKS_SHOWN = 30;

export default async function UscisReceiptBlocksPage() {
  const [meta, doc, issuedRuns] = await Promise.all([getSampleMeta(), getSampleBlocks(), getSampleIssued()]);
  const today = easternDay();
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
  const monthsDoc = await getSampleMonths().catch(softFail<SampleMonthsDoc | null>("uscis-receipt-blocks.getSampleMonths", null));
  // Whether a filing month can be followed by email yet (FILING_MONTH_ALERTS_OPEN): closed when it can't be read, as
  // the sign-up refuses while the switch is off.
  const monthAlertsOpen = await queryStatic(api.monthAlerts.isOpen, {}, revalidate).catch(softFail("uscis-receipt-blocks.monthAlertsOpen", false));
  const movesDoc = await getSampleDayMoves().catch(softFail<Awaited<ReturnType<typeof getSampleDayMoves>>>("getSampleDayMoves", null));
  const movedOn = movesDoc && movesDoc.total > 0 ? formatWeekdayDay(movesDoc.day) : null;
  const moved = movedOn && movesDoc ? dayMoves(movesDoc.blocks) : null;
  // The list's own time, written when its moves were counted; a list from before it carries none and says none. The
  // load's time can't stand in: a load that stops before counting its day leaves its time newer than the list.
  const movedAt = movesDoc && typeof movesDoc.counted_at === "number" ? movesDoc.counted_at : null;
  // The page is past its markup budget already (1.53 MB live, Dec 1 2026): the most-moved blocks are named, the rest counted.
  const movedShown = moved ? moved.rows.slice(0, MOVED_BLOCKS_SHOWN) : [];
  const movedRest = moved && movesDoc
    ? { blocks: moved.rows.length - movedShown.length + movesDoc.more, cases: movesDoc.total - movedShown.reduce((n, r) => n + r.moves, 0) }
    : { blocks: 0, cases: 0 };

  // Each form's receipt months, from the one record the form month pages show: where USCIS is, the bars, the table.
  const views: FormView[] = monthsDoc ? BOARD_FORMS.map(({ form, name }) => formView(monthsDoc, form, name)).filter((v) => v.rows.length > 0) : [];
  const pageOf = (form: string) => FORM_PAGES.find((p) => p.form === form) ?? null;
  const packed = views.map((v) => {
    const page = pageOf(v.form);
    return packForm(v, page ? formMonthPath(page.slug, "{month}") : null, page ? mixNote(page) : null);
  });
  const opened = [...new Set(packed.flatMap((p) => openedMonths(p)))];
  const packedBlocks = packBlocks(doc?.by_block ?? {}, opened, packed.map((p) => p.form));
  const table = views.map((v) => ({ form: v.form, rows: monthLines(v) }));

  // How far USCIS has got with each form (monthReached): the answer to "which month is USCIS on", the first thing
  // under the search box.
  const reachedForms = NOW_FORMS.flatMap((form) => {
    const v = views.find((x) => x.form === form);
    return v?.reached ? [{ form, name: v.name, ...v.reached, blocks: doc ? blocksInMonth(doc, v.reached.reached.month) : null }] : [];
  });
  // The same forms for someone with no receipt number: the months each can be followed for, by the same rule.
  const monthFollows = monthAlertsOpen && monthsDoc
    ? reachedForms.flatMap((r) => (isMonthForm(r.form) ? [{ form: r.form, name: r.name, months: followableMonths(monthsDoc, r.form) }] : []))
    : [];
  // How long half a month's cases took: the reached month's age at the sample's day, form by form.
  const waits = monthsDoc
    ? views.flatMap((v) => (v.reached ? [{ v, reached: v.reached.reached, wait: monthWait(v.reached.reached.month, monthsDoc.as_of), page: pageOf(v.form) }] : []))
    : [];

  // The page's questions in words, from the I-485 card's own figures (receiptBlocksFaq), shown and given as FAQPage data.
  const i485Reached = reachedForms.find((r) => r.form === "I-485") ?? null;
  const faqs = receiptBlocksFaq(i485Reached ? { reached: i485Reached.reached, blocks: i485Reached.blocks } : null, meta?.as_of ?? "");
  // The answer first, under the title: 25 words at most (scripts/audit_headings.py), the live sentence included.
  const lede = i485Reached
    ? `USCIS has decided at least half the online I-485s filed through ${monthYear(i485Reached.reached.month)}. Type your receipt to see how cases numbered near yours are moving.`
    : "Type your receipt number to see how the cases numbered near yours are moving.";
  // The step layout's own parts lead the chapter bar (your case, right now, the pick: the receipt months).
  const chapters = doc && meta
    ? [
        ...(moved && movesDoc ? [{ id: "moved-day", label: "What moved" }] : []),
        ...(waits.length ? [{ id: "how-long", label: "How long" }] : []),
        { id: counted.length ? "whole-blocks" : "every-block", label: "Blocks" },
      ]
    : [];

  const dataset = meta
    ? datasetSchemaFor(SITE_URL, ["uscis-sample"], {
        name: "Case statuses in USCIS receipt blocks",
        description: DESCRIPTION,
        url: `${SITE_URL}${PATH}`,
        ...(/^\d{4}-\d{2}-\d{2}$/.test(meta.as_of) ? { dateModified: meta.as_of } : {}),
        variableMeasured: ["USCIS case status", "USCIS form", "USCIS receipt block"],
      })
    : null;

  // The step pages' one layout (src/components/board/step/StepPage.tsx, Dec 2 2026). The pick is the receipt months:
  // the sample holds no record of decisions by USCIS's own day that a page can read (its moves are dated by the day our
  // check saw them), so its pick and compare is by the month USCIS received the cases, one form at a time.
  const loaded = !!doc && !!meta;
  return (
    <StepPage
      picture="queue"
      head={
        <>
          {dataset ? <JsonLdScript schema={dataset} /> : null}
          <JsonLdScript schema={getFAQPageSchema(faqs)} />
        </>
      }
      title="USCIS receipt blocks: where approvals are now"
      lead={keepWhole(lede)}
      chapters={chapters}
      yourCase={
        <>
          <div className="border-2 border-border bg-tint p-5 shadow-hard sm:p-6">
            <BlockSearch />
          </div>{" "}
          {/* Once the header's second line: the header holds the answer alone, as every step page's does. */}
          <p className="mt-3 max-w-2xl text-base leading-relaxed text-muted-foreground">
            Each figure comes from a spread of receipt numbers we check on USCIS&apos;s own Case Status page.{" "}
            <Link href="/uscis-decisions" className="link">
              Every case it saw decided each day
            </Link>
            .{" "}
            <Link href="/guides/uscis-receipt-number" className="link">
              How to read a USCIS receipt number
            </Link>
            .
          </p>
        </>
      }
      now={
        !doc || !meta ? (
          <p className="max-w-2xl border-2 border-border bg-card p-5 text-base leading-relaxed">
            The sample&apos;s first figures load overnight. Until then, check your own case on{" "}
            <Link href="/uscis-case-status" className="link">
              the USCIS case status page
            </Link>
            .
          </p>
        ) : (
          <div id="where-now" className="scroll-mt-24">
            {reachedForms.length > 0 && monthsDoc ? (
              <section aria-labelledby="reached-title">
                <h3 id="reached-title" className="font-heading text-xl font-bold sm:text-2xl">
                  Which receipt month USCIS has reached
                </h3>{" "}
                <p className="mt-2 max-w-2xl text-base leading-relaxed text-muted-foreground">
                  {`The newest month whose cases are at least half decided, for cases filed online, ${formatAsOf(monthsDoc.as_of)}. Field offices and service centers move at their own pace, so it isn't your place in a line.`}
                </p>{" "}
                <div className="mt-4 grid grid-cols-1 gap-4 [&>*]:min-w-0 sm:grid-cols-2 lg:grid-cols-3">
                  {/* A phone opens the first and lists the others as form and month, one line each to tap. */}
                  {reachedForms.map((r, i) => (
                    <ReachedMonthCard key={r.form} form={r.form} name={r.name} reached={r.reached} next={r.next} blocks={r.blocks} compact={i > 0} />
                  ))}
                </div>{" "}
                <I130CategoryNote className="mt-3" />{" "}
                {monthFollows.some((f) => f.months.length > 0) ? (
                  <MonthFollowForm forms={monthFollows} source="uscis-receipt-blocks" className="mt-6 border-2 border-border bg-card p-5" />
                ) : null}{" "}
                {i485Reached ? (
                  <ShareLine
                    quiet
                    className="mt-6"
                    event="board_line_shared"
                    line={`USCIS has decided at least half the online I-485s filed through ${monthYear(i485Reached.reached.month)}, in PERM Tracker's sample on ${formatAsOf(monthsDoc.as_of)}. ${SITE_URL}/uscis-receipt-blocks`}
                    day={monthsDoc.as_of}
                    picture={
                      <LinePicture
                        spec={{
                          kind: "figure",
                          kicker: "PERM Tracker's USCIS receipt sample",
                          title: "I-485s filed through",
                          value: monthYear(i485Reached.reached.month) ?? i485Reached.reached.month,
                          under: ["At least half the online ones are decided", `Checked by ${formatAsOf(monthsDoc.as_of)}`],
                        }}
                        line={`USCIS has decided at least half the online I-485s filed through ${monthYear(i485Reached.reached.month)}, in PERM Tracker's sample on ${formatAsOf(monthsDoc.as_of)}.`}
                        file="uscis-receipt-sample"
                        event="board_line_shared"
                        day={monthsDoc.as_of}
                      />
                    }
                  />
                ) : null}
              </section>
            ) : null}

            <section className="mt-10" aria-labelledby="now-title">
              <h3 id="now-title" className="font-heading text-xl font-bold sm:text-2xl">
                Where the sample sees approvals, {formatAsOf(meta.as_of)}
              </h3>{" "}
              {/* Two to a row on a phone, so the four counts fit one screen. */}
              <div className={`mt-4 grid grid-cols-2 gap-3 sm:gap-4 [&>*]:min-w-0 [&>*]:p-3 max-sm:[&>:last-child:nth-child(odd)]:col-span-2 sm:[&>*]:p-5 ${issued ? "lg:grid-cols-4" : "sm:grid-cols-3"}`}>
                <div className="border-2 border-border bg-card p-5">
                  <p className="text-sm font-bold text-muted-foreground">
                    <KeepWhole>{"I-485 approvals seen up to block"}</KeepWhole>
                  </p>{" "}
                  <p className="mt-2 font-mono text-lg font-bold leading-none min-[380px]:text-2xl sm:text-4xl">{i485?.stopAfter ?? "none yet"}</p>{" "}
                  <p className="mt-2 text-base">The newest block where the sample saw an approved green card application.</p>
                </div>{" "}
                <div className="border-2 border-border bg-card p-5">
                  <p className="text-sm font-bold text-muted-foreground">Cases in the sample</p>{" "}
                  <p className="mt-2 font-heading text-lg font-bold leading-none min-[380px]:text-2xl sm:text-4xl tabular-nums">{formatInt(meta.cases)}</p>{" "}
                  <p className="mt-2 text-base">Every form, online and paper filings.</p>
                </div>{" "}
                <div className="border-2 border-border bg-card p-5">
                  <p className="text-sm font-bold text-muted-foreground">Online blocks with cases</p>{" "}
                  <p className="mt-2 font-heading text-lg font-bold leading-none min-[380px]:text-2xl sm:text-4xl tabular-nums">{formatInt(held.length)}</p>{" "}
                  <p className="mt-2 text-base">Each block is 100,000 online (IOE) receipt numbers.</p>
                </div>
                {issued ? (
                  <div className="border-2 border-border bg-card p-5">
                    <p className="text-sm font-bold text-muted-foreground">Online receipts issued a day</p>{" "}
                    <p className="mt-2 font-heading text-lg font-bold leading-none min-[380px]:text-2xl sm:text-4xl tabular-nums">{formatInt(issued.perDay)}</p>{" "}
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
          </div>
        )
      }
      pick={
        // The chapter bar's "Pick a period" and the old #receipt-months both land here.
        <div id="pick" className="scroll-mt-24">
          {loaded && packed.length && monthsDoc ? (
            <section id="receipt-months" className="mt-12 max-sm:mt-0 scroll-mt-24" aria-labelledby="months-title">
              <SectionFold
                headingId="months-title"
                headingClass="sm:text-4xl"
                title="Every receipt month"
                line={
                  i485Reached
                    ? `Each form by the month received. I-485: half decided through ${monthYear(i485Reached.reached.month)}.`
                    : "Each form by the month USCIS received it."
                }
              >
              <p className="mt-2 max-w-3xl text-base leading-relaxed text-muted-foreground">
                {keepWhole(
                  `Every online case of a form by the month USCIS received it, each at its newest status on ${formatAsOf(monthsDoc.as_of)}. Set each month or quarter against the one before or a year earlier, and open one to its receipt blocks.`,
                )}
              </p>{" "}
              <div className="mt-6">
                <ReceiptMonths forms={packed} blocks={packedBlocks} table={table} today={today} />
              </div>{" "}
              <CsvLink csv={monthsCsv(views)} filename="uscis-receipt-months.csv" className="mt-4" />{" "}
              {/* How a month is counted sits under the months, folded. */}
              <FinePrint summary="How a case's month is counted" className="mt-4">
                <p>
                  {keepWhole(
                    "A decided case's page shows only the day of the decision, so its month comes from the receipt numbers around it. A month's share approved climbs as the month ages.",
                  )}
                </p>
              </FinePrint>
              </SectionFold>
            </section>
          ) : null}
        </div>
      }
      pictures={
        loaded && meta ? (
          <>
            {moved && movesDoc ? (
              <section id="moved-day" className="mt-12 max-sm:mt-0 scroll-mt-24" aria-labelledby="moved-title">
                <SectionFold headingId="moved-title" title={`What moved on ${movedOn}`} line={`${formatInt(movesDoc.total)} cases changed status, block by block.`}>
                <p className="mt-2 max-w-2xl text-base leading-relaxed text-muted-foreground">
                  {`The sample saw ${formatInt(movesDoc.total)} cases change status that day, in ${formatInt(moved.rows.length + movesDoc.more)} blocks. ${
                    movedAt ? `Counted ${checkedLabel(movedAt)}, once the day was whole. ` : ""
                  }Each bar shows what they changed to.`}
                </p>{" "}
                <ChartTips label={`Every case the sample saw change status on ${movedOn}`} className="mt-4 max-w-3xl">
                  <BlockMixBar mix={moved.mix} label={`Every case the sample saw change status on ${movedOn}`} />
                </ChartTips>{" "}
                <ul className="mt-2 flex max-w-3xl flex-wrap gap-x-5 gap-y-1 text-sm" aria-label="Key">
                  {moved.mix.groups.map((g) => (
                    <li key={g.key} className="flex items-center gap-2">
                      <span aria-hidden="true" className={`size-4 border-2 border-border ${g.fill}`} />
                      <span>{keepWhole(g.label)}</span>{" "}
                      <span className="font-mono tabular-nums">{formatInt(g.n)}</span>
                    </li>
                  ))}
                </ul>{" "}
                <ul id="moved-blocks" className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 [&>*]:min-w-0">
                  {movedShown.map(({ block, moves, mix, lead }) => (
                    <li key={block} className="flex flex-col gap-1">
                      {" "}
                      <Link href={`/uscis-receipt-blocks/${block}`} className="blk-row flex-1">
                        <span className="blk-id">{block}</span>{" "}
                        <span className="blk-meta">{`${formatInt(moves)} changed, ${lead}`}</span>
                      </Link>{" "}
                      <BlockMixBar mix={mix} label={`${block}: the ${formatInt(moves)} cases that changed status`} size="sm" />
                    </li>
                  ))}
                </ul>{" "}
                <ListPages listId="moved-blocks" total={movedShown.length} perPage={15} phonePerPage={10} paramKey="moved" noun="blocks" />
                {movedRest.blocks > 0 ? (
                  <p className="mt-2 text-base text-muted-foreground">
                    {`The other ${formatInt(movedRest.blocks)} ${movedRest.blocks === 1 ? "block" : "blocks"} had ${formatInt(movedRest.cases)} ${movedRest.cases === 1 ? "change" : "changes"} between them. Each block's page shows its own.`}
                  </p>
                ) : null}{" "}
                <div className="mt-6 max-w-2xl border-2 border-border bg-card p-5">
                  <h3 className="font-heading text-lg font-bold">Get this list each day</h3>{" "}
                  <div className="mt-2">
                    <BlockFollowForm daily source="blocks-moved" />
                  </div>
                </div>
                </SectionFold>
              </section>
            ) : null}

            {waits.length && monthsDoc ? (
              <section id="how-long" className="mt-12 max-sm:mt-0 scroll-mt-24" aria-labelledby="wait-title">
                <SectionFold
                  headingId="wait-title"
                  title={"How long half a month\u2019s cases take"}
                  line={`${waits[0]!.v.name}: half decided within ${monthWaitText(waits[0]!.wait)}. Open it for every form.`}
                >
                <p className="mt-2 max-w-3xl text-base leading-relaxed text-muted-foreground">
                  {keepWhole(
                    `Each card is a form's newest receipt month that USCIS has decided at least half of, and how long ago its cases were filed. The figures are as of ${formatAsOf(monthsDoc.as_of)}.`,
                  )}
                </p>{" "}
                <FigureRow className="mt-4">
                  {waits.map(({ v, reached, wait, page }) => (
                    <Fragment key={v.form}>
                      {" "}
                      <Figure
                        kind="measured"
                        label={`${v.name}: half decided within`}
                        icon={<TimerIcon weight="bold" className="text-primary-text" />}
                        value={monthWaitText(wait)}
                        note={
                          <>
                            {keepWhole(`Filed in ${monthYear(reached.month)}: ${formatWholeShare(reached.decided)} of ${formatInt(reached.counted)} decided.`)}
                            {page ? (
                              <>
                                {" "}
                                <Link href={`/uscis-processing-times/${page.slug}`} className="link -my-3 inline-flex min-h-11 items-center">
                                  {keepWhole(`USCIS's own ${v.form} times`)}
                                </Link>
                              </>
                            ) : null}
                          </>
                        }
                      />
                    </Fragment>
                  ))}
                </FigureRow>{" "}
                <FinePrint summary="Which cases count" className="mt-4">
                  <p>
                    {keepWhole(
                      "Every kind of each form counts, since USCIS's status page doesn't say which kind a case is. USCIS's own figures are on each form's processing times page.",
                    )}
                  </p>
                </FinePrint>
                </SectionFold>
              </section>
            ) : null}

            {counted.length ? (
              <section id="whole-blocks" className="mt-12 max-sm:mt-0 scroll-mt-24" aria-labelledby="whole-title">
                <SectionFold headingId="whole-title" title="Blocks with every number checked" line={`${formatInt(counted.length)} ${counted.length === 1 ? "block" : "blocks"}, each counted exactly.`}>
                <p className="mt-2 max-w-2xl text-base leading-relaxed text-muted-foreground">
                  Each of these blocks had all 100,000 receipt numbers checked, one at a time, so its figures count every
                  case in it. Open one for its full card.
                </p>{" "}
                <WholeBlockCards
                  id="whole-blocks-list"
                  rows={counted.map(({ block, mix }): WholeBlockRow => [block, mix.total, mixCounts(mix)])}
                />{" "}
                <ListPages listId="whole-blocks-list" total={counted.length} perPage={24} phonePerPage={10} paramKey="whole" noun="blocks" />
                </SectionFold>
              </section>
            ) : null}

            <section className="mt-12 max-w-2xl border-2 border-border bg-card p-5" aria-labelledby="follow-title">
              <h2 id="follow-title" className={CARD_TITLE}>
                Email me when a block moves
              </h2>{" "}
              <div className="mt-2">
                <BlockFollowForm source="uscis-receipt-blocks" />
              </div>
            </section>
            <section className="mt-12" aria-label="Approved share by block" data-embed="uscis-receipt-blocks">
              <FigurePlate
                title="Of every 100 cases, how many are approved"
                subject={`Sampled cases of one form, ${formatAsOf(meta.as_of)}`}
                source="Receipt numbers we check on USCIS's Case Status page, each counted at its newest status."
              >
                <BlockApprovalChart series={series} />
              </FigurePlate>
            </section>

            <section id="every-block" className="mt-12 scroll-mt-24 max-sm:mt-6" aria-labelledby="all-title">
              <SectionFold headingId="all-title" title="Every block with cases" line={`${formatInt(held.length)} online blocks, each with its own page.`}>
              <BlockLinkList
                id="blocks"
                rows={held.map(({ block, forms: f }): BlockLinkRow => {
                  const total = f.reduce((n, x) => n + x.counted, 0);
                  const top = f.find((x) => x.form === "I-485") ?? f[0]!;
                  return [block, `${formatInt(total)} cases, ${top.form} ${formatWholeShare(top.approved.share)} approved`];
                })}
              />{" "}
              <ListPages listId="blocks" total={held.length} perPage={60} phonePerPage={25} noun="blocks" />
              </SectionFold>
            </section>

            {paperBlocks.length ? (
              <section className="mt-12 max-sm:mt-0" aria-labelledby="paper-title">
                <SectionFold headingId="paper-title" title={"Paper filings\u2019 blocks"} line={`${formatInt(paperBlocks.length)} blocks of mailed filings.`}>
                <p className="mt-2 max-w-2xl text-base leading-relaxed text-muted-foreground">
                  A paper receipt&apos;s block is 10,000 numbers from one service center&apos;s count for a fiscal year.
                  Each shows the cases we&apos;ve checked in it so far.
                </p>{" "}
                <BlockLinkList
                  id="paper-blocks"
                  metaRight
                  rows={paperBlocks.map(({ block, total, office }): BlockLinkRow => [block, `${office}, ${formatInt(total)} cases checked`])}
                />{" "}
                <ListPages listId="paper-blocks" total={paperBlocks.length} perPage={60} phonePerPage={25} paramKey="paper" noun="blocks" />
                </SectionFold>
              </section>
            ) : null}
          </>
        ) : null
      }
      how={
        <div className="space-y-6">
          <div>
            <h3 id="read-title" className="font-heading text-lg font-bold">
              How to read a block
            </h3>{" "}
            <CaveatBox className="mt-2 max-w-3xl">
              <ul className="list-disc space-y-2 pl-5 text-base leading-relaxed">
                <li>
                  An online block is 100,000 receipt numbers in a row, named by its first eight characters (IOE09366). A
                  paper filing&apos;s block is 10,000 numbers from one service center&apos;s count for a fiscal year,
                  named by its first nine (EAC359021). USCIS doesn&apos;t say what a paper receipt&apos;s digits mean, so
                  that&apos;s our reading of the numbers we&apos;ve checked.
                </li>{" "}
                <li>
                  Most receipt numbers follow the day USCIS received the case. That holds for online numbers that start{" "}
                  IOE0 and for each service center&apos;s yearly count (EAC, LIN, SRC, WAC and MSC), where numbers side by
                  side are usually days apart. It doesn&apos;t hold for online numbers that start IOE8 or IOE9: neighbors
                  there can be years apart, so a lower number isn&apos;t an earlier case. We compared the received days on
                  USCIS&apos;s own notices, read December 23, 2026.
                </li>{" "}
                <li>
                  These are samples. A block with 20 sampled cases of a form can be off by 20 points, which is why every
                  share shows its margin and its count.
                </li>{" "}
                <li>
                  USCIS doesn&apos;t decide strictly in receipt order. Field offices, interviews and evidence requests move
                  cases at different speeds, so a later block can show approvals before an earlier one.
                </li>{" "}
                <li>
                  Your own case&apos;s status is on USCIS&apos;s Case Status page. This page shows how cases near yours
                  are moving, never your case itself.
                </li>
              </ul>
            </CaveatBox>
          </div>{" "}
          <div>
            <h3 id="method-title" className="font-heading text-lg font-bold">
              How the sample works
            </h3>{" "}
            <div className="mt-2 max-w-3xl space-y-3 text-base leading-relaxed text-soft">
              <p>
                Each day we check a spread of receipt numbers on USCIS&apos;s public Case Status page and record the
                status it shows. The numbers are drawn at random across each month&apos;s range, with extra draws in the
                blocks people ask about, and a pending case from that draw is checked again each week to see it move.
                The newest numbers are also checked one by one, and those keep the status they had on the day they were
                read. A number counts once, at its newest status. Shares are weighted to the size of each range, and each
                comes with a 95% margin from the number of cases behind it. A receipt number typed into the lookup joins
                the numbers our sample checks each week, with the numbers around it, and is counted apart from the
                sample&apos;s random draw. We publish totals from this sample and, on each receipt block&apos;s page and in
                our search, the receipt numbers we checked, with the last status we saw for each and the day we saw it.
                Those pages are kept out of search engines.
              </p>{" "}
              <p>
                Every day we also check each online block up to the newest number USCIS has given out. The cases found
                between two of those checks got their numbers in between, so dividing them by the hours between the
                checks gives the receipts issued a day. We add up a full week of checks first, because nights and
                weekends are quiet and one check alone would mislead.
              </p>{" "}
              <p>
                The receipt months are this page&apos;s pick: each form&apos;s cases by the month USCIS received them, by
                month, quarter or fiscal year, set beside the one before or a year earlier. The sample doesn&apos;t yet
                keep its decisions by the day USCIS made them, so a day, a week or a range can&apos;t be picked here.
              </p>
            </div>
          </div>
        </div>
      }
      questions={
        <section aria-labelledby="faq-title">
          <h3 id="faq-title" className="font-heading text-lg font-bold">
            Questions people ask
          </h3>{" "}
          <div className="mt-2 max-w-3xl">
            <FaqList items={faqs} />
          </div>
        </section>
      }
      sources={<DataProvenance datasets={["uscis-sample"]} className="mt-2" />}
    />
  );
}
