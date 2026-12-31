/**
 * /uscis-receipt-blocks: the USCIS board (U1 stage 4), "which receipt block is USCIS processing?" (Batch 3). A
 * receipt or block typed in opens that block's page. Then one answer with one picture (the filing month each form is
 * half decided through), the next questions as cards, and the block finder; every other part is a line that opens:
 * every receipt month, what moved, how long half a month's cases took, the blocks counted whole, the approval chart and
 * receipts issued a day. How to read it, the questions and the sources are folded at the foot.
 *
 * On the step pages' one layout (src/components/board/step/StepPage.tsx, Dec 2 2026): your case (the block search),
 * right now (the answer, the cards, the finder), the pick (the receipt months: one form by month, quarter or fiscal
 * year, against the period before or a year earlier), then the pictures. The shared day-by-day pick waits for a record
 * of the sample's decisions by USCIS's own day: its moves are dated by the day our check saw them
 * (uscis_sample_events).
 *
 * ONE RECORD FOR THE MONTHS. The answer, the bars, the month table, the wait and the words read the sample's months
 * (perm_docs 'uscis_sample_months'), the document each form's month pages show (/uscis-processing-times/[form]/[month]),
 * so the board and those pages agree (src/lib/uscisBoard.ts). Every figure is the sample's and dated; no receipt
 * number shows here (the Privacy Policy, "Our sample of USCIS cases": each block's own page lists its checked numbers).
 */

import { LinePicture } from "@/components/tools/LinePicture";
import { CsvLink } from "@/components/ui/csv-link";
import type { Metadata } from "next";
import Link from "next/link";
import { IntentLink } from "@/components/ui/intent-link";
import { Fragment, type ReactNode } from "react";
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
import { getTwoWeeks } from "@/lib/db/uscisDecisions";
import { weekChange, weekPair } from "@/lib/uscisWeeks";
import { MONTH_FLOOR } from "@convex/lib/sampleMonths";
import { formatAsOf, formatMonthDay, formatWeekdayDay } from "@/lib/dolFormat";
import { openGraphBase } from "@/lib/openGraphBase";
import { withSocialCard } from "@/lib/socialCard";
import { BlockFollowForm } from "@/components/uscis/BlockFollowForm";
import { MonthFollowForm } from "@/components/uscis/MonthFollowForm";
import { formFollow } from "@/lib/monthFollow";
import { api } from "@convex/_generated/api";
import { queryStatic } from "@/lib/convexStatic";
import { BlockFinder, type FinderRow } from "@/components/uscis/BlockFinder";
import { ReachedAnswer, type ReachedForm } from "@/components/uscis/ReachedAnswer";
import { MovedBlockList, type MovedBlockRow } from "@/components/uscis/MovedBlockList";
import { WholeBlockCards, type WholeBlockRow } from "@/components/uscis/WholeBlockCards";
import { Sparkline } from "@/components/data/Sparkline";
import { BarRows } from "@/components/data/BarRows";
import { checkedLabel, easternDay } from "@/lib/time";
import { BOARD_FORMS, formView, monthLines, monthsCsv, monthWait, monthWaitText, NOW_FORMS, packBlocks, packForm, type FormView } from "@/lib/uscisBoard";
import { FORM_PAGES } from "@/lib/uscisForms";
import { issuedWeek } from "@/lib/uscisIssued";
import { formMonthPath, mixNote } from "@/lib/uscisMonthShare";
import { openedMonths } from "@/lib/uscisMonthBars";
import { blockCoverage, blockForms, blocksInMonth, approvalChart, blockStatusMix, dayMoves, mixCounts, PAPER_BLOCK_INDEX_MIN, parseBlock, receiptBlocksFaq, type SampleMonthsDoc } from "@/lib/uscisSample";
import { monthYear } from "@convex/lib/months";
import { IOE_NOT_HOW_FILED, IOE_NUMBERS, IOE_SOURCE, withIoeNumbers } from "@convex/lib/receiptWords";
import { FaqList } from "@/components/tools/FaqList";
import { getFAQPageSchema } from "@/lib/structuredData";
import { GuidesFor } from "@/components/content/GuidesFor";
import { JsonLdScript } from "@/components/seo/JsonLdScript";
import { ShareLine } from "@/components/updates/ShareLine";
import { SITE_URL } from "@/lib/constants/site";
import { datasetSchemaFor } from "@/lib/datasetSchema";
import { RECEIPT_PREFIXES } from "@/lib/uscis/receipt";
import { formatInt, formatWholeShare } from "@/lib/format";
import { CARD_TITLE } from "@/lib/pageTitle";
import { andWords } from "@convex/lib/format";

const TITLE = "USCIS Receipt Blocks: Where Approvals Are Now";
const DESCRIPTION =
  "Type your receipt number or block to see how cases near yours are moving: the share approved in each block, from a sample of USCIS receipts.";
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
/** The filing months the answer's columns draw, newest last. */
const MONTHS_DRAWN = 18;

/** One next question's answer: what it asks, its figure and picture, and where the rest of it is. */
function NextAnswer({ ask, figure, picture, href, more }: { ask: string; figure: string; picture: ReactNode; href: string; more: string }) {
  return (
    <div className="flex flex-col border-2 border-border bg-card p-5">
      <p className="text-sm font-bold text-muted-foreground">{keepWhole(ask)}</p>{" "}
      <p className="mt-2 font-heading text-2xl font-bold leading-none tabular-nums sm:text-3xl">{keepWhole(figure)}</p>{" "}
      <div className="mt-3">{picture}</div>{" "}
      <p className="mt-auto pt-2 text-base">
        <IntentLink href={href} className="link inline-flex min-h-11 items-center font-bold">
          {keepWhole(more)}
        </IntentLink>
      </p>
    </div>
  );
}

export default async function UscisReceiptBlocksPage() {
  const [meta, doc, issuedRuns] = await Promise.all([getSampleMeta(), getSampleBlocks(), getSampleIssued()]);
  const weeks = await getTwoWeeks().catch(softFail("uscis-receipt-blocks.weeks", null));
  const today = easternDay();
  const issued = issuedWeek(issuedRuns);
  // The blocks the census checked one number at a time, newest first: the ones people pass around as a picture.
  const whole = doc ? Object.keys(doc.by_block).filter((b) => blockCoverage(doc.by_block[b]).every).sort().reverse() : [];
  const mixes = whole.length ? await getBlockMixes(whole).catch(softFail<Awaited<ReturnType<typeof getBlockMixes>>>("getBlockMixes", {})) : {};
  const counted = whole
    .map((block) => ({ block, mix: blockStatusMix(Object.values(mixes[block] ?? {}).flat()) }))
    .filter((b) => b.mix.total > 0);
  const series = doc ? approvalChart(doc) : [];
  const held = doc
    ? Object.keys(doc.by_block)
        .sort()
        .map((block) => ({ block, forms: blockForms(doc.by_block[block] ?? {}) }))
        .filter((b) => b.forms.length > 0)
    : [];
  const i485 = series.find((s) => s.form === "I-485");
  // Service center numbers' blocks (Nov 29 2026), by center and newest first, once enough of a block's cases are checked that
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
  // Each of those forms' recent filing months as the answer's columns.
  const answers: ReachedForm[] = monthsDoc
    ? reachedForms.map((r) => ({
        ...r,
        wait: monthWait(r.reached.month, monthsDoc.as_of),
        months: (views.find((v) => v.form === r.form)?.rows ?? [])
          .slice(0, MONTHS_DRAWN)
          .reverse()
          .map((m) => [m.month, m.counted >= MONTH_FLOOR ? 1 - m.open : null, m.counted] as const),
      }))
    : [];
  // Every block a reader can find: the online ones newest first (IOE0, whose numbers are given out in date order, ahead
  // of the rest), then the service centers'.
  const finderRows: FinderRow[] = [
    ...[...held].sort((a, b) => Number(b.block.startsWith("IOE0")) - Number(a.block.startsWith("IOE0")) || b.block.localeCompare(a.block)).map(({ block, forms: f }): FinderRow => {
      const total = f.reduce((n, x) => n + x.counted, 0);
      const top = f.find((x) => x.form === "I-485") ?? f[0]!;
      const from = doc?.by_block[block]?._received_from;
      const to = doc?.by_block[block]?._received_to;
      const month = (d: unknown) => (typeof d === "string" ? d.slice(0, 7) : "");
      return [block, `${formatInt(total)} cases, ${top.form} ${formatWholeShare(top.approved.share)} approved`, f.map((x) => x.form).join(" "), month(from), month(to)];
    }),
    ...paperBlocks.map(({ block, total, office }): FinderRow => [block, `${office}, ${formatInt(total)} cases checked`, "", "", ""]),
  ];
  const week = weekPair(weeks, null);
  const newestApproval = i485?.stopAfter ?? null;
  // Two blocks to try in the box: an online one and a service center's.
  const examples = [newestApproval ?? held.at(-1)?.block, paperBlocks[0]?.block].filter((b): b is string => !!b);
  // The same forms for someone with no receipt number: the months each can be followed for, by the same rule.
  const monthFollows = monthAlertsOpen && monthsDoc
    ? reachedForms.flatMap((r) => formFollow(monthsDoc, r.form, r.name) ?? [])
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
    ? `USCIS has decided at least half the ${withIoeNumbers("I-485s")} filed through ${monthYear(i485Reached.reached.month)}. Type your receipt to see how nearby numbers are moving.`
    : "Type your receipt number to see how the cases numbered near yours are moving.";
  // The step layout's own parts lead the chapter bar (your case, right now, the pick: the receipt months).
  const chapters = doc && meta
    ? [
        ...(moved && movesDoc ? [{ id: "moved-day", label: "What moved" }] : []),
        ...(waits.length ? [{ id: "how-long", label: "How long" }] : []),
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
      nowChapters={finderRows.length ? [{ id: "every-block", label: "Find a block" }] : []}
      chapters={chapters}
      yourCase={
        <>
          <div className="border-2 border-border bg-tint p-5 shadow-hard sm:p-6">
            <BlockSearch />
          </div>{" "}
          {examples.length ? (
            <p className="mt-3 flex flex-wrap items-center gap-x-4 text-base">
              Try{" "}
              {examples.map((b) => (
                <Fragment key={b}>
                  <IntentLink href={`/uscis-receipt-blocks/${b}`} className="link inline-flex min-h-11 items-center font-mono font-bold">
                    {b}
                  </IntentLink>{" "}
                </Fragment>
              ))}
              <Link href="/guides/uscis-receipt-number" className="link inline-flex min-h-11 items-center">
                How to read a receipt number
              </Link>
            </p>
          ) : null}
        </>
      }
      now={
        !doc || !meta ? (
          <p className="max-w-2xl border-2 border-border bg-card p-5 text-base leading-relaxed">
            The first figures aren&apos;t in yet. Until then, check your own case on{" "}
            <Link href="/uscis-case-status" className="link">
              the USCIS case status page
            </Link>
            .
          </p>
        ) : (
          <div id="where-now" className="scroll-mt-24">
            {answers.length > 0 && monthsDoc ? (
              <section aria-labelledby="reached-title">
                <h3 id="reached-title" className="scroll-mt-24 font-heading text-xl font-bold sm:text-2xl">
                  Which receipt month USCIS has reached
                </h3>{" "}
                <p className="mt-1 text-base text-muted-foreground">{keepWhole(`${IOE_NUMBERS}, ${formatAsOf(monthsDoc.as_of)}.`)}</p>{" "}
                <div className="mt-4">
                  <ReachedAnswer forms={answers} />
                </div>{" "}
                {i485Reached ? (
                  <ShareLine
                    quiet
                    className="mt-4"
                    event="board_line_shared"
                    line={`USCIS has decided at least half the ${withIoeNumbers("I-485s")} filed through ${monthYear(i485Reached.reached.month)}, in the cases PERM Tracker checked by ${formatAsOf(monthsDoc.as_of)}. ${SITE_URL}/uscis-receipt-blocks`}
                    day={monthsDoc.as_of}
                    picture={
                      <LinePicture
                        spec={{
                          kind: "figure",
                          kicker: "PERM Tracker's USCIS receipt checks",
                          title: "I-485s filed through",
                          value: monthYear(i485Reached.reached.month) ?? i485Reached.reached.month,
                          under: [`At least half are decided (${IOE_NUMBERS})`, `Checked by ${formatAsOf(monthsDoc.as_of)}`],
                        }}
                        line={`USCIS has decided at least half the ${withIoeNumbers("I-485s")} filed through ${monthYear(i485Reached.reached.month)}, in the cases PERM Tracker checked by ${formatAsOf(monthsDoc.as_of)}.`}
                        file="uscis-receipt-sample"
                        event="board_line_shared"
                        day={monthsDoc.as_of}
                      />
                    }
                  />
                ) : null}
              </section>
            ) : null}

            <section className="mt-8" aria-labelledby="now-title">
              <h3 id="now-title" className="font-heading text-xl font-bold sm:text-2xl">
                What else is moving
              </h3>{" "}
              <div className="mt-4 grid grid-cols-1 gap-4 [&>*]:min-w-0 sm:grid-cols-2 lg:grid-cols-3">
                {moved && movesDoc ? (
                  <NextAnswer
                    ask={`Cases with a new status on ${movedOn}`}
                    figure={formatInt(movesDoc.total)}
                    picture={<BlockMixBar mix={moved.mix} label={`Cases with a new status on ${movedOn}`} />}
                    href="#moved-day"
                    more="Which blocks moved"
                  />
                ) : null}{" "}
                {newestApproval && i485 ? (
                  <NextAnswer
                    ask="Newest block with an approved I-485"
                    figure={newestApproval}
                    picture={
                      <>
                        <Sparkline
                          points={i485.runs.map(([, , counted, count]) => (counted > 0 ? (count / counted) * 100 : 0))}
                          tone="good"
                          className="h-12"
                        />{" "}
                        <p className="mt-2 text-sm text-soft">{keepWhole("Share of I-485s approved, from older blocks to newer ones.")}</p>
                      </>
                    }
                    href={`/uscis-receipt-blocks/${newestApproval}`}
                    more="Open that block"
                  />
                ) : null}{" "}
                {week && weeks ? (
                  <NextAnswer
                    ask="Approvals we saw in the last full week"
                    figure={formatInt(week.approved.now)}
                    picture={
                      <>
                        <BarRows
                          label="Cases seen approved, week against week"
                          rows={[
                            { key: "now", label: `7 days to ${formatAsOf(weeks.to)}`, value: week.approved.now, text: formatInt(week.approved.now), tone: "green" },
                            { key: "before", label: "The 7 days before", value: week.approved.before, text: formatInt(week.approved.before) },
                          ]}
                        />{" "}
                        <p className="mt-2 text-base">{keepWhole(`${weekChange(week)[0]!.toUpperCase()}${weekChange(week).slice(1)}.`)}</p>
                      </>
                    }
                    href="/uscis-decisions#this-week"
                    more="See it day by day"
                  />
                ) : null}
              </div>
            </section>

            {finderRows.length ? (
              <section id="every-block" className="mt-12 scroll-mt-24" aria-labelledby="all-title">
                <h3 id="all-title" className="scroll-mt-24 font-heading text-xl font-bold sm:text-2xl">
                  Find a block
                </h3>{" "}
                <BlockFinder rows={finderRows} forms={series.map((x) => x.form)} />
              </section>
            ) : null}
          </div>
        )
      }
      pick={
        // The chapter bar's "Pick a period" and the old #receipt-months both land here.
        <div id="pick" className="scroll-mt-24">
          {loaded && packed.length && monthsDoc ? (
            <section id="receipt-months" className="mt-12 max-sm:mt-0 scroll-mt-24" aria-labelledby="months-title">
              <SectionFold
                foldOnWide
                headingId="months-title"
                title="Every receipt month"
                line={
                  i485Reached
                    ? `Each form by the month received. I-485: half decided through ${monthYear(i485Reached.reached.month)}.`
                    : "Each form by the month USCIS received it."
                }
              >
              <p className="mt-2 max-w-3xl text-base leading-relaxed text-muted-foreground">
                {keepWhole(
                  `Every case of a form with an IOE number, by the month USCIS received it, each at its newest status on ${formatAsOf(monthsDoc.as_of)}. Set each month or quarter against the one before or a year earlier, and open one to its receipt blocks.`,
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
                <SectionFold foldOnWide headingId="moved-title" title={`What moved on ${movedOn}`} line={`${formatInt(movesDoc.total)} cases had a new status, block by block.`}>
                <p className="mt-2 max-w-2xl text-base leading-relaxed text-muted-foreground">
                  {`We found a new status on ${formatInt(movesDoc.total)} cases that day, in ${formatInt(moved.rows.length + movesDoc.more)} blocks. USCIS may have made the change a few days before. ${
                    movedAt ? `Counted ${checkedLabel(movedAt)}, once the day was whole. ` : ""
                  }Each bar shows what they changed to.`}
                </p>{" "}
                <ChartTips label={`Every case we found with a new status on ${movedOn}`} className="mt-4 max-w-3xl">
                  <BlockMixBar mix={moved.mix} label={`Every case we found with a new status on ${movedOn}`} />
                </ChartTips>{" "}
                <ul className="mt-2 flex max-w-3xl flex-wrap gap-x-5 gap-y-1 text-sm" aria-label="Key">
                  {moved.mix.groups.map((g) => (
                    <li key={g.key} className="flex items-center gap-2">
                      <span aria-hidden="true" className={`size-4 border-2 border-border ${g.fill}`} />
                      <span>{keepWhole(g.label)}</span>{" "}
                      <span className="font-mono tabular-nums">{formatInt(g.n)}</span>{" "}
                    </li>
                  ))}
                </ul>{" "}
                <MovedBlockList
                  id="moved-blocks"
                  rows={movedShown.map(({ block, moves, mix, lead }): MovedBlockRow => [block, moves, lead, mix.total, mixCounts(mix)])}
                />{" "}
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
                  foldOnWide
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
                                <IntentLink href={`/uscis-processing-times/${page.slug}`} className="link -my-3 inline-flex min-h-11 items-center">
                                  {keepWhole(`USCIS's own ${v.form} times`)}
                                </IntentLink>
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
                <SectionFold foldOnWide headingId="whole-title" title="Blocks with every number checked" line={`${formatInt(counted.length)} ${counted.length === 1 ? "block" : "blocks"}, each counted exactly.`}>
                <p className="mt-2 max-w-2xl text-base leading-relaxed text-muted-foreground">
                  Each of these blocks had all 100,000 receipt numbers checked, one at a time, so its figures count every
                  case in it. Open one for its full card.
                </p>{" "}
                <WholeBlockCards
                  id="whole-blocks-list"
                  rows={counted.map(({ block, mix }): WholeBlockRow => [block, mix.total, mixCounts(mix)])}
                />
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
            </section>{" "}
            {monthFollows.length > 0 ? (
              <MonthFollowForm forms={monthFollows} source="uscis-receipt-blocks" className="mt-6 max-w-2xl border-2 border-border bg-card p-5" />
            ) : null}{" "}
            <section className="mt-12 max-sm:mt-0" aria-labelledby="approved-title" data-embed="uscis-receipt-blocks">
              <SectionFold
                foldOnWide
                headingId="approved-title"
                title="Of every 100 cases, how many are approved"
                line={newestApproval ? `By receipt block. I-485 approvals reach block ${newestApproval}.` : "By receipt block, one form at a time."}
              >
                <FigurePlate
                  title="Approved out of every 100"
                  subject={`Cases we checked of one form, ${formatAsOf(meta.as_of)}`}
                  source="USCIS receipts we checked, each counted at its newest status."
                >
                  <BlockApprovalChart series={series} />
                </FigurePlate>
              </SectionFold>
            </section>

            {issued ? (
              <section className="mt-12 max-sm:mt-0" aria-labelledby="issued-title">
                <SectionFold
                  foldOnWide
                  headingId="issued-title"
                  title="How many new receipts USCIS issues"
                  line={`${formatInt(issued.perDay)} IOE receipts issued a day.`}
                >
                  <p className="mt-2 max-w-2xl text-base leading-relaxed">
                    <KeepWhole>
                      {`New IOE receipt numbers USCIS issued in the week to ${formatMonthDay(issued.to)}${
                        issued.forms.length ? `, most for the ${andWords(issued.forms.map((f) => f.form))}` : ""
                      }.`}
                    </KeepWhole>
                  </p>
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
                  An IOE block is 100,000 receipt numbers in a row, named by its first eight characters (IOE09366). A
                  service center&apos;s block is 10,000 numbers from its count for a fiscal year, named by its first
                  nine (EAC359021). USCIS doesn&apos;t say what the digits after a center&apos;s letters mean, so
                  that&apos;s our reading of the numbers we&apos;ve checked.
                </li>{" "}
                <li>
                  {IOE_NOT_HOW_FILED}{" "}
                  <a href={IOE_SOURCE} target="_blank" rel="noopener noreferrer" className="link">
                    USCIS&apos;s account page
                  </a>{" "}
                  says so.
                </li>{" "}
                <li>
                  Most receipt numbers follow the day USCIS received the case. That holds for numbers that start{" "}
                  IOE0 and for each service center&apos;s yearly count (EAC, LIN, SRC, WAC and MSC), where numbers side by
                  side are usually days apart. It doesn&apos;t hold for numbers that start IOE8 or IOE9: neighbors
                  there can be years apart, so a lower number isn&apos;t an earlier case. We compared the received days on
                  USCIS&apos;s own notices, read December 23, 2026.
                </li>{" "}
                <li>
                  We check a large share of each block, not all of it. A block with 20 checked cases of a form can be off
                  by 20 points, which is why every share shows its margin and its count.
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
              How these figures are made
            </h3>{" "}
            <div className="mt-2 max-w-3xl space-y-3 text-base leading-relaxed text-soft">
              <p>
                Each figure is estimated from a large random sample of USCIS receipts
                {meta ? `, ${formatInt(meta.cases)} cases in ${formatInt(held.length)} IOE blocks so far` : ""}. A
                number counts once, at its newest status. Shares are weighted to the size of each range, and each
                comes with a 95% margin from the number of cases behind it. A receipt number typed into the lookup joins the sample, with the numbers around it, and is counted apart. We publish totals from this sample and, on each receipt block&apos;s page and in
                our search, the receipt numbers we checked, with the last status we saw for each and the day we saw it.
                Those pages are kept out of search engines.
              </p>{" "}
              <p>
                The receipts issued a day come from how far the newest number USCIS has given out moves over a full
                week, because nights and weekends are quiet.
              </p>{" "}
              <p>
                The receipt months are this page&apos;s pick: each form&apos;s cases by the month USCIS received them, by
                month, quarter or fiscal year, set beside the one before or a year earlier. We don&apos;t yet
                keep decisions by the day USCIS made them, so a day, a week or a range can&apos;t be picked here.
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
          <GuidesFor page="/uscis-receipt-blocks" />
        </section>
      }
      sources={<DataProvenance datasets={["uscis-sample"]} className="mt-2" />}
    />
  );
}
