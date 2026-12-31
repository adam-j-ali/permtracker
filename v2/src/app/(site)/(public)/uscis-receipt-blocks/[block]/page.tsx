/**
 * /uscis-receipt-blocks/IOE09366: one block's answer first (its forms, the share approved with its margin, the newest
 * moves the sample saw, the blocks either side), then where it sits on the chart. Any other receipt range of 7 to 12
 * characters is a page of its own here (SlicePage.tsx, Dec 16 2026: /uscis-receipt-blocks/IOE0936 holds ten blocks,
 * /uscis-receipt-blocks/IOE093661 a tenth of one); a name that's neither is a 404. A real block the sample hasn't
 * reached says so, points to its neighbours and stays out of search.
 *
 * Service center numbers have blocks too (Nov 29 2026): /uscis-receipt-blocks/EAC359021 is 10,000 of
 * a center's lockbox numbers, /uscis-receipt-blocks/SRC35304 one day's (convex/lib/receiptBlocks.ts). Until the
 * sample's estimate reaches paper numbers, a paper block's page draws the card from the cases checked there, with no
 * estimated share, and says how its digits are read.
 */

import { MoreText, firstSentence } from "@/components/data/MoreText";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound, permanentRedirect } from "next/navigation";

import { DataProvenance } from "@/components/data/DataProvenance";
import { JsonLdScript } from "@/components/seo/JsonLdScript";
import { FigurePlate } from "@/components/tools/FigurePlate";
import { shareTimelineHref } from "@convex/lib/timelineShareRoads";
import { BlockApprovalChart } from "@/components/uscis/BlockApprovalChart";
import { BlockApprovalDays } from "@/components/uscis/BlockApprovalDays";
import { BlockFollowAndCheck } from "@/components/uscis/BlockFollowAndCheck";
import { LookupFollowBox } from "@/components/tools/LookupFollowBox";
import { BlockNeighbours } from "@/components/uscis/BlockNeighbours";
import { BlockSearch } from "@/components/uscis/BlockSearch";
import { BlockStatusChooser } from "@/components/uscis/BlockStatusChooser";
import { I130CategoryNote } from "@/components/uscis/I130Categories";
import { KeepWhole, keepWhole } from "@/components/ui/keep-whole";
import { CaveatBox } from "@/components/ui/note";
import { FoldedFigures } from "@/components/ui/phone-table";
import { PagedTable } from "@/components/ui/paged-table";
import { BlockFormBars } from "@/components/uscis/BlockFormBars";
import { BlockEbSplit } from "@/components/uscis/BlockEbSplit";
import { BlockPremium } from "@/components/uscis/BlockPremium";
import { PhonePart } from "@/components/ui/phone-part";
import { ebSplitShown } from "@/lib/uscisEbSplit";
import { formatDays } from "@/lib/format";
import { SampleMoves } from "@/components/uscis/SampleMoves";
import { IntentLink } from "@/components/ui/intent-link";
import { SliceSteps } from "@/components/uscis/SliceSteps";
import { parseSlice, sliceOfInput } from "@convex/lib/receiptSlices";
import { sliceMetadata, slicePage } from "./SlicePage";
import { blockDaysView, datedApprovals, formDays, NO_BLOCK_DAYS, weekAnswer } from "@/lib/blockDays";
import { readBlockDays } from "@/lib/db/blockDays";
import {
  getBlockFiguresFor,
  getBlockMix,
  getBlockWholeDays,
  getBlockMixes,
  getBlockMoves,
  getEbSplit,
  getHeldSampleBlocks,
  getMixBlockTotals,
  getOnlineBlock,
  getPaperBlockFigures,
  getPetitionDays,
  getSampleBlocks,
  getSampleMeta,
  getSampleNext,
} from "@/lib/db/uscisSample";
import { statusHref } from "@/lib/uscisStatusPages";
import { STEP_TITLES } from "@/components/uscis/BlockStatusKey";
import { blockPremium } from "@/lib/blockPremium";
import { CrumbData } from "@/components/seo/CrumbData";
import { SITE_URL } from "@/lib/constants/site";
import { datasetSchemaFor } from "@/lib/datasetSchema";
import { formatAsOf } from "@/lib/dolFormat";
import { openGraphBase } from "@/lib/openGraphBase";
import { softFail } from "@/lib/softRead";
import { ShareFirstGate } from "@/components/community/ShareFirst";
import { StepsByStage } from "@/components/community/StepFigures";
import { STAGE_GROUPS } from "@/lib/stepStages";
import { getReportedSummary } from "@/lib/db/reportedSummary";
import { stepsIn, type ReportedSummary, type StepGroup } from "@/lib/reportedSummary";
import { withSocialCard } from "@/lib/socialCard";
import { PAGE_TITLE, SECTION_TITLE } from "@/lib/pageTitle";
import { APPROVAL_DAYS } from "@convex/lib/blockApprovals";
import { daysBetween } from "@/lib/time";
import {
  PAPER_BLOCK_INDEX_MIN,
  blockCoverage,
  blockFormChoices,
  packChoice,
  blockForms,
  countedForms,
  blockRange,
  blockShareLine,
  approvalChart,
  countedExactly,
  neighbours,
  neighboursIn,
  numberOrderNote,
  paperBlockWords,
  parseBlock,
} from "@/lib/uscisSample";
import { yearNotStarted } from "@convex/lib/receiptBlocks";
import { formatInt, formatWholeShare } from "@/lib/format";
import { FoldCaret } from "@/components/data/Fold";
import { SplitBar } from "@/components/data/FigureVisual";
import { PagePicture } from "@/components/ui/page-picture";
import { SilentUpdateLink } from "@/components/uscis/SilentUpdateLink";

export const revalidate = 3600;


/** The forms a green card timeline has a date for, so only their blocks ask for one. */
const HEAD_NUMBER = "px-4 py-2 text-right";

const GREEN_CARD_FORMS = new Set(["I-130", "I-140", "I-485", "I-765", "I-131"]);

/** The reported-timeline stages that are a form's own step. */
const STAGE_FORM: Partial<Record<StepGroup, string>> = { i140: "I-140", i485: "I-485" };

export async function generateStaticParams(): Promise<{ block: string }[]> {
  // The online blocks the estimate holds are built ahead; a paper block's page is built on its first visit.
  const doc = await getSampleBlocks().catch(softFail("uscis-receipt-blocks params", null));
  if (!doc) return [];
  return Object.keys(doc.by_block)
    .filter((b) => parseBlock(b)?.series === "online" && blockForms(doc.by_block[b] ?? {}).length > 0)
    .map((block) => ({ block }));
}

/** Whether a block's page goes to search engines: the estimate holds its cases, or (on paper) enough were checked. */
async function heldForSearch(block: string): Promise<boolean> {
  const parsed = parseBlock(block);
  if (!parsed) return false;
  if (parsed.series === "online") return blockForms((await getOnlineBlock(block)) ?? {}).length > 0;
  const mix = await getBlockMix(block);
  const total = mix ? Object.values(mix.byForm).reduce((n, rows) => n + rows.reduce((k, r) => k + r.n, 0), 0) : 0;
  return total >= PAPER_BLOCK_INDEX_MIN;
}

/** Whether a block's page counts its approvals by day: every number checked, and a week of whole days. */
async function countsByDay(block: string): Promise<boolean> {
  const [figs, whole] = await Promise.all([getOnlineBlock(block), getBlockWholeDays(block)]);
  return Boolean(whole && blockCoverage(figs, block).every && daysBetween(whole.from, whole.to) >= APPROVAL_DAYS - 1);
}

/** What the block's page holds, for its search snippet and its Dataset node alike. */
function blockDescription(block: string, parsed: ReturnType<typeof parseBlock>, byDay: boolean): string {
  if (byDay) return `How many cases USCIS approved in receipt block ${block} today, yesterday and each day before, by form, and how many are approved, denied or waiting.`;
  return parsed && parsed.series !== "online"
    ? `Every case we've checked in USCIS receipt block ${block}: how many are approved, denied or waiting, form by form.`
    : `Every case's status in USCIS receipt block ${block}: how many are approved, denied or waiting, and the share approved for each form.`;
}

const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;

export async function generateMetadata({ params }: { params: Promise<{ block: string }> }): Promise<Metadata> {
  const { block } = await params;
  const parsed = parseBlock(block);
  // Any other receipt range of 7 to 12 characters has a page of its own (SlicePage.tsx).
  const slice = parsed ? null : parseSlice(block);
  if (slice) return sliceMetadata(slice);
  const held = parsed ? await heldForSearch(block) : false;
  const byDay = parsed?.series === "online" && (await countsByDay(block).catch(softFail("countsByDay", false)));
  const title = byDay ? `${block}: Approvals Each Day, Every Case Status` : `USCIS Receipt Block ${block}: Case Statuses`;
  const description = blockDescription(block, parsed, byDay);
  const path = `/uscis-receipt-blocks/${block}`;
  return withSocialCard(
    {
      title,
      description,
      alternates: { canonical: path },
      openGraph: { ...openGraphBase, title: `${title} | PERM Tracker`, description, url: path },
      ...(held ? {} : { robots: { index: false, follow: true } }),
    },
    "uscis-receipt-blocks",
  );
}

export default async function UscisReceiptBlockPage({ params }: { params: Promise<{ block: string }> }) {
  const { block } = await params;
  // A block typed in lower case (as people paste it from a notice or a message) opens its page.
  if (block !== block.toUpperCase() && parseBlock(block.toUpperCase())) permanentRedirect(`/uscis-receipt-blocks/${block.toUpperCase()}`);
  const parsed = parseBlock(block);
  if (!parsed) {
    // Any other receipt range of 7 to 12 characters (convex/lib/receiptSlices.ts) has a page of its own; one written in
    // lower case, with dashes or with its end masked ("ioe0936-6xxxx") opens it.
    const slice = parseSlice(block);
    if (slice) return slicePage(slice);
    const typed = sliceOfInput(block);
    if (typed && typed !== block) permanentRedirect(`/uscis-receipt-blocks/${typed}`);
    notFound();
  }
  const online = parsed.series === "online";
  const paper = online ? null : paperBlockWords(block);
  const orderNote = numberOrderNote(block);
  const around = blockRange(block, 2);
  const slice = parseSlice(block);
  const [meta, doc, aroundFigs, moves, mixRows, aroundMixes, eb, runTotals, paperFigs, approvals, reported, petitions, nextDoc] = await Promise.all([
    getSampleMeta(),
    getHeldSampleBlocks(),
    getBlockFiguresFor(around),
    getBlockMoves(block).catch(softFail("getBlockMoves", [])),
    getBlockMix(block).catch(softFail("getBlockMix", null)),
    getBlockMixes(around).catch(softFail("getBlockMixes", {} as Awaited<ReturnType<typeof getBlockMixes>>)),
    // The block's I-485s filed with an I-485J (plan N27 L). A failed read loses only that section.
    getEbSplit(block).catch(softFail("getEbSplit", null)),
    // A paper block's neighbours come from the stored counts: the estimate doesn't hold paper blocks yet.
    online ? Promise.resolve({} as Record<string, number>) : getMixBlockTotals(parsed.head).catch(softFail("getMixBlockTotals", {} as Record<string, number>)),
    // A paper lockbox block's own estimate, kept apart from the online blocks' (Nov 29 2026).
    online ? Promise.resolve(null) : getPaperBlockFigures(block).catch(softFail("getPaperBlockFigures", null)),
    readBlockDays(block, block),
    getReportedSummary().catch(softFail<ReportedSummary | null>("getReportedSummary", null)),
    getPetitionDays(block).catch(softFail("getPetitionDays", null)),
    getSampleNext().catch(softFail("uscis-receipt-blocks/[block]/page.getSampleNext", null)),
  ]);
  // The key's waiting steps link to their status's page, where it has one.
  const stepLinks = Object.fromEntries(
    Object.entries(STEP_TITLES).flatMap(([step, title]) => {
      const href = statusHref(nextDoc, title);
      return href ? [[step, href]] : [];
    }),
  );
  const choices = mixRows ? blockFormChoices(mixRows.byForm) : [];
  const mix = choices[0]?.mix ?? null;
  const figs = online ? aroundFigs[block] : (paperFigs ?? undefined);
  const coverage = blockCoverage(figs, block);
  const daysView = coverage.every ? blockDaysView(approvals, choices.map((c) => c.key)) : NO_BLOCK_DAYS;
  const answer = weekAnswer(daysView.days, block);
  const forms = coverage.every && mixRows ? countedForms(mixRows.byForm) : figs ? blockForms(figs) : [];
  // Every share is a count of every number: a margin column would repeat each share as its own range.
  // Counted in full only: in a sample the piles are the draw's.
  const premium = coverage.every && petitions ? blockPremium(petitions, coverage.received, petitions.as_of) : null;
  const exact = forms.every((f) => countedExactly(f.approved, coverage.every));
  const near = online
    ? doc
      ? neighbours(doc, block)
      : { before: null, after: null }
    : neighboursIn(Object.keys(runTotals).filter((b) => (runTotals[b] ?? 0) > 0), block);
  // This block and the two either side, each as its status bar (the blocks the sample holds cases in).
  const besideRows = around
    .filter((b) => aroundMixes[b])
    .map((b) => ({ block: b, every: blockCoverage(aroundFigs[b], b).every, choices: blockFormChoices(aroundMixes[b] ?? {}).map(packChoice) }))
    .filter((r) => r.choices.length > 0);
  const lead = forms.find((f) => f.form === "I-485") ?? forms[0];
  const total = forms.reduce((n, f) => n + f.counted, 0);
  const series = online && doc && forms.length ? approvalChart(doc) : [];
  const hasMix = Boolean(mix && mix.total > 0);
  const formCount = mixRows ? Object.entries(mixRows.byForm).filter(([f, rows]) => f !== "" && rows.some((r) => r.n > 0)).length : 0;
  const hasCases = Boolean(lead) || hasMix;
  const holdsI130 = forms.some((f) => f.form === "I-130") || Boolean(mixRows?.byForm["I-130"]?.some((r) => r.n > 0));
  // A paper block of a fiscal year that hasn't started can't be on anyone's notice (not-found.tsx says so).
  if (!hasCases && yearNotStarted(block)) notFound();
  const path = `/uscis-receipt-blocks/${block}`;
  // A Dataset only where the page has cases to describe; the shared bar can't name a block, so its trail is here too.
  const dataset = hasCases
    ? datasetSchemaFor(SITE_URL, ["uscis-sample"], {
        name: `Case statuses in USCIS receipt block ${block}`,
        description: blockDescription(block, parsed, Boolean(answer)),
        url: `${SITE_URL}${path}`,
        ...(meta && ISO_DAY.test(meta.as_of) ? { dateModified: meta.as_of } : {}),
        variableMeasured: ["USCIS case status", "USCIS form", ...(answer ? ["Cases approved each day"] : [])],
      })
    : null;

  // The green card stages this block's forms are steps of, where people's reports have a figure.
  const reportedStages = STAGE_GROUPS.filter(
    (st) =>
      st.groups.some((g) => forms.some((f) => f.form === STAGE_FORM[g])) &&
      stepsIn(reported?.steps ?? [], ...st.groups).some((s) => s.median !== null),
  );

  const finder = (
    <div className="mt-6 max-w-3xl border-2 border-border bg-tint p-4 sm:p-5">
      <BlockSearch />
    </div>
  );
  // Which way the block moved: the newest changes seen, then the week's approvals against the week before.
  const movement = (
    <>
      {hasCases ? <SampleMoves moves={moves} /> : null}{" "}
      <BlockApprovalDays block={block} {...daysView} />
    </>
  );
  // The step most people have reported, for the closed line over their days.
  const longestReported = reportedStages
    .flatMap((st) => stepsIn(reported?.steps ?? [], ...st.groups))
    .filter((st) => st.median !== null)
    .sort((a, b) => b.n - a.n)[0];

  return (
    <div className="mx-auto w-full max-w-7xl px-4 pb-12 sm:px-6 sm:pb-16">
      <CrumbData path={path} name={`USCIS receipt block ${block}`} />
      {dataset ? <JsonLdScript schema={dataset} /> : null}
      <div className="pt-10 sm:pt-12" />
      <header>
        <PagePicture name="queue" />{" "}
        <h1 className={PAGE_TITLE}>
          USCIS receipt block <span className="font-mono">{block}</span>
        </h1>{" "}
        <p className="mt-4 max-w-2xl text-lg leading-relaxed text-muted-foreground">
          {paper
            ? `How the cases among the ${formatInt(parsed.size)} receipt numbers that start ${block} are moving${meta ? `, ${formatAsOf(meta.as_of)}` : ""}. They're ${paper.where}.`
            : (answer ?? `How the cases among the 100,000 receipt numbers that start ${block} are moving${meta ? `, ${formatAsOf(meta.as_of)}` : ""}.`)}
        </p>
      </header>{" "}
      {paper || orderNote ? (
        <div className="mt-6 max-w-3xl border-l-4 border-chart-blue bg-card p-4 text-base leading-relaxed">
          {paper ? (
            <MoreText gist={firstSentence(paper.reading)} gistOpensNote>
              <p>{paper.reading}</p>
            </MoreText>
          ) : (
            <p>{orderNote}</p>
          )}
        </div>
      ) : null}{" "}
      {mix && mixRows && mix.total > 0 ? null : finder}{" "}
      {mix && mixRows && mix.total > 0 ? (
        <section className="mt-8" aria-labelledby="card-title">
          <h2 id="card-title" className="sr-only">
            Every case&apos;s status in {block}
          </h2>{" "}
          <BlockStatusChooser
            block={block}
            asOf={mixRows.as_of}
            every={coverage.every}
            choices={choices}
            lines={Object.fromEntries(choices.map((c) => [c.key, blockShareLine(block, mixRows.as_of, c.mix, coverage, c, datedApprovals(formDays(daysView.days, c.key)))]))}
            received={coverage.received}
            blockCases={coverage.every ? mix.total : undefined}
            blockNumbers={parsed.size}
            estimated={forms.length > 0}
            stepLinks={stepLinks}
            days={daysView.days}
            below={finder}
          />{" "}
          {movement}{" "}
          {online ? (
            <p className="mt-3 text-base">
              <IntentLink href="/uscis-receipt-blocks#receipt-months" className="link inline-flex min-h-11 items-center">
                See these forms by the month USCIS received them
              </IntentLink>
            </p>
          ) : null}{" "}
          {coverage.every && forms.length ? (
            <p className="text-base">
              <IntentLink href={`/uscis-receipt-blocks/${block}/numbers`} className="link inline-flex min-h-11 items-center"><span>See each number checked in {block}</span></IntentLink>
            </p>
          ) : null}{" "}
          {forms.some((f) => f.form === "I-485") ? (
            <p className="text-base">
              <IntentLink href="/i485-by-field-office" className="link inline-flex min-h-11 items-center">
                <KeepWhole>{"Each field office's posted I-485 time"}</KeepWhole>
              </IntentLink>
            </p>
          ) : null}{" "}
          <BlockFollowAndCheck block={block} again={coverage.every} source="uscis-block-page" />
        </section>
      ) : null}

      {holdsI130 ? <I130CategoryNote className="mt-6" /> : null}{" "}
      {!hasCases ? (
        <div className="mt-8 max-w-2xl border-2 border-border bg-card p-5 text-base leading-relaxed">
          <p>
            {doc || !online
              ? "We haven't checked any cases in this block yet. The nearest blocks with cases:"
              : "The first figures aren't in yet."}
          </p>{" "}
          <NeighbourLinks near={near} />
        </div>
      ) : null}

      {mix && mixRows && mix.total > 0 ? null : movement}{" "}
      {lead ? (
        <>
          {/* A block counted in full has said both of these in its status card; an estimate's margin needs its own box. */}
          {coverage.every && hasMix ? null : (
            <section className="mt-8" aria-labelledby="answer-title">
              <h2 id="answer-title" className="sr-only">
                The block at a glance
              </h2>{" "}
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 [&>*]:min-w-0">
                <div className="border-2 border-border bg-card p-5">
                  <p className="text-sm font-bold text-muted-foreground">{keepWhole(lead.form)} cases approved</p>{" "}
                  <p className="mt-2 font-heading text-5xl font-bold leading-none tabular-nums">{formatWholeShare(lead.approved.share)}</p>{" "}
                  <SplitBar
                    className="mt-3"
                    parts={[
                      { value: lead.approved.count, tone: "good" },
                      { value: lead.counted - lead.approved.count, tone: "none" },
                    ]}
                    label={`${formatInt(lead.approved.count)} of ${formatInt(lead.counted)} ${lead.form} cases checked are approved`}
                  />{" "}
                  <p className="mt-2 text-base">
                    {countedExactly(lead.approved, coverage.every) ? (
                      <>
                        {formatInt(lead.approved.count)} of {formatInt(lead.counted)} checked.{" "}
                        {coverage.every ? "Every number in the block was checked, so this is an exact count." : null}
                      </>
                    ) : (
                      <>
                        {formatInt(lead.approved.count)} of {formatInt(lead.counted)} checked, likely between {formatWholeShare(lead.approved.low)} and{" "}
                        {formatWholeShare(lead.approved.high)} of the block&apos;s {keepWhole(lead.form)} cases.
                      </>
                    )}
                  </p>
                </div>{" "}
                <div className="border-2 border-border bg-card p-5">
                  <p className="text-sm font-bold text-muted-foreground">{coverage.every ? "Cases counted" : "Cases in the estimate"}</p>{" "}
                  <p className="mt-2 font-heading text-5xl font-bold leading-none tabular-nums">{formatInt(total)}</p>{" "}
                  <p className="mt-2 text-base">
                    Across {forms.length} {forms.length === 1 ? "form" : "forms"}, each counted at its newest status.
                    {coverage.every ? null : " Numbers people typed in don't count toward the shares."}
                  </p>{" "}
                  <p className="mt-3 text-base">
                    <IntentLink href={`/uscis-receipt-blocks/${block}/numbers`} className="link inline-flex min-h-11 items-center"><span>See each number checked in {block}</span></IntentLink>
                  </p>
                </div>
              </div>
            </section>
          )}

          <section className="mt-10" aria-labelledby="forms-title">
            <h2 id="forms-title" className={SECTION_TITLE}>
              Each form in {block}
            </h2>{" "}
            <BlockFormBars forms={forms} block={block} exact={exact} />{" "}
            <details className="group/fold mt-4">
              <summary className="link inline-flex min-h-11 cursor-pointer items-center text-base gap-1.5">The same figures as a table{" "}<FoldCaret /></summary>{" "}
              <PagedTable
                className="mt-4"
                label={`Each form in ${block}`}
                tableClassName="w-full border-2 border-border text-left text-base sm:min-w-[560px]"
                headClassName="bg-tint"
                noun="forms"
                columns={[
                  { label: "Form", className: "px-4 py-2", keys: forms.map((f) => f.form) },
                  { label: exact ? "Cases" : "Checked", className: HEAD_NUMBER, keys: forms.map((f) => f.counted), descending: true, fold: true },
                  { label: "Approved", className: HEAD_NUMBER, keys: forms.map((f) => f.approved.share), descending: true },
                  ...(exact ? [] : [{ label: "Margin", className: "px-4 py-2", fold: true }]),
                  { label: "Evidence request", className: HEAD_NUMBER, keys: forms.map((f) => f.figure.groups.rfe.share), descending: true, fold: true },
                  { label: "Still waiting", className: HEAD_NUMBER, keys: forms.map((f) => f.figure.groups.waiting.share), descending: true },
                ]}
                rows={forms.map((f) => (
                  <tr key={f.form} className="border-t-2 border-border max-sm:[&>td]:align-top">
                        <th scope="row" className="px-4 py-2 font-mono font-bold max-sm:align-top min-[360px]:max-sm:w-3/5">
                          {keepWhole(f.form)}{" "}
                          <FoldedFigures
                            wrap
                            className="font-sans"
                            items={[
                              { key: "counted", label: exact ? "Cases" : "Checked", value: formatInt(f.counted) },
                              { key: "margin", label: "Margin", value: exact ? null : `${formatWholeShare(f.approved.low)} to ${formatWholeShare(f.approved.high)}` },
                              { key: "rfe", label: "Evidence request", value: formatWholeShare(f.figure.groups.rfe.share) },
                            ]}
                          />
                        </th>
                        <td className="px-4 py-2 text-right tabular-nums max-sm:hidden">{formatInt(f.counted)}{" "}</td>
                        <td className="px-4 py-2 text-right tabular-nums">{formatWholeShare(f.approved.share)}{" "}</td>
                        {exact ? null : (
                          <td className="px-4 py-2 tabular-nums text-muted-foreground max-sm:hidden">
                            {formatWholeShare(f.approved.low)} to {formatWholeShare(f.approved.high)}{" "}
                          </td>
                        )}
                        <td className="px-4 py-2 text-right tabular-nums max-sm:hidden">{formatWholeShare(f.figure.groups.rfe.share)}{" "}</td>
                        <td className="px-4 py-2 text-right tabular-nums">{formatWholeShare(f.figure.groups.waiting.share)}{" "}</td>
                      </tr>
                ))}
              />
            </details>
            {!reportedStages.length && forms.some((f) => GREEN_CARD_FORMS.has(f.form)) ? (
              <p className="mt-4 max-w-2xl text-base leading-relaxed">
                {keepWhole("Is your case part of a green card? Share your dates, with no account and no case number, so others can see how long each step took.")}{" "}
                <IntentLink href={shareTimelineHref()} className="link inline-flex min-h-11 items-center">
                  Add my dates
                </IntentLink>
              </p>
            ) : null}
          </section>{" "}
          {/* The sample's figures above stay open to all. People's reported days sit behind the same ask as the office
              pages: share or skip. */}
          {reportedStages.length && reported ? (
            <PhonePart shutOn="both" title="How long each step took, as people report it" line={longestReported ? `${longestReported.label}: half done within ${formatDays(longestReported.median!)}` : undefined}>
              <ShareFirstGate shareHref={shareTimelineHref()}>
                <StepsByStage steps={reported.steps} stages={reportedStages} headingLevel={3} shareHref={shareTimelineHref()} />
              </ShareFirstGate>
            </PhonePart>
          ) : null}{" "}
          {premium ? (
            <PhonePart row shutOn="both" title="Likely premium I-140s" line={`About ${formatInt(premium.fast.n)} of ${formatInt(premium.cases)} (${formatWholeShare(premium.fast.n / premium.cases)})`}>
              <BlockPremium block={block} split={premium} />
            </PhonePart>
          ) : null}{" "}
          {/* Only once the night's split exists: before its first load, "the numbers don't settle it" would be untrue. */}
          {eb && forms.some((f) => f.form === "I-485") ? (
            <PhonePart
              row
              shutOn="both"
              title="Employment-based I-485s"
              line={ebSplitShown(eb.split) ? `${formatWholeShare(eb.split.approved.share)} approved` : "The receipt numbers don't settle it here"}
            >
              <BlockEbSplit block={block} split={eb.split} allApproved={forms.find((f) => f.form === "I-485")?.approved.share ?? null} />
            </PhonePart>
          ) : null}
        </>
      ) : hasMix && mix ? (
        <section className="mt-8" aria-labelledby="checked-title">
          <h2 id="checked-title" className="sr-only">
            The cases checked in {block}
          </h2>{" "}
          <div className="max-w-2xl border-2 border-border bg-card p-5">
            <p className="text-sm font-bold text-muted-foreground">Cases checked so far</p>{" "}
            <p className="mt-2 font-heading text-5xl font-bold leading-none tabular-nums">{formatInt(mix.total)}</p>{" "}
            <p className="mt-2 text-base">
              {formCount
                ? `Across ${formCount} ${formCount === 1 ? "form" : "forms"}, each case counted at its newest status.`
                : "Each case counted at its newest status."}
            </p>{" "}
            <p className="mt-3 text-base">
              <IntentLink href={`/uscis-receipt-blocks/${block}/numbers`} className="link inline-flex min-h-11 items-center"><span>See each number checked in {block}</span></IntentLink>
            </p>
          </div>
        </section>
      ) : null}

      {/* The block's answer ends with the lookup's box. Its email follow already sits in the answer above, so the box
          offers the road alone, once: the reader's own receipt from the block. A block is many people's numbers, so the
          road half carries none. */}
      {hasCases ? <LookupFollowBox kind="block" className="max-w-4xl sm:mt-12" /> : null}
      <SilentUpdateLink className="mt-8 max-w-4xl" />

      {lead && online ? (
        <PhonePart shutOn="both" title="Where this block sits" line={`${formatWholeShare(lead.approved.share)} of its ${lead.form} cases are approved`}>
        <section className="mt-6" aria-label="Where this block sits">
          <FigurePlate
            title={`Where ${block} sits among the blocks`}
            subject={meta ? `Share approved in each block, ${formatAsOf(meta.as_of)}` : "Share approved in each block"}
            source="Our large sample of USCIS receipts, each counted at its newest status."
          >
            <BlockApprovalChart series={series} highlight={block} />
          </FigurePlate>
        </section>
        </PhonePart>
      ) : null}

      {hasCases && (besideRows.length > 1 || near.before || near.after) ? (
        <PhonePart row shutOn="both" title="The blocks either side" line={[near.before, near.after].filter(Boolean).join(" and ") || undefined}>
        <section className="mt-6" aria-labelledby="near-title">
          <h2 id="near-title" className={SECTION_TITLE}>
            The blocks either side
          </h2>{" "}
          {besideRows.length > 1 ? <BlockNeighbours block={block} rows={besideRows} /> : <NeighbourLinks near={near} />}
        </section>
        </PhonePart>
      ) : null}

      {/* The ranges a tenth of the block and the range ten times as wide (receiptSlices.ts), uncounted here so the block's
          page reads nothing more than it did. */}
      {hasCases && slice ? (
        <PhonePart row shutOn="both" title="Narrower and wider" line="Smaller ranges inside this block, and the one ten times wider">
          <SliceSteps slice={slice} />
        </PhonePart>
      ) : null}

      <section className="mt-10 max-w-3xl" aria-label="About these figures">
        <CaveatBox>
          <p className="text-base leading-relaxed">
            {coverage.every
              ? "Every number in this block was checked, so these are counts of its cases, not estimates from a sample. "
              : lead
                ? "These are samples, so a share from few cases can be well off: its margin says how far. "
                : "Not every number in this block has been checked, and the ones that were aren't a random draw from it, so these counts describe the cases checked so far. "}
            USCIS doesn&apos;t decide strictly in receipt order. For your own case, use{" "}
            <Link href="/uscis-case-status" className="link">
              the USCIS case status page
            </Link>
            .
          </p>
        </CaveatBox>{" "}
        <DataProvenance datasets={["uscis-sample"]} className="mt-6" />
      </section>
    </div>
  );
}

function NeighbourLinks({ near }: { near: { before: string | null; after: string | null } }) {
  const items = [near.before, near.after].filter((b): b is string => b !== null);
  if (!items.length) return null;
  return (
    <ul className="mt-3 flex flex-wrap gap-3">
      {items.map((b) => (
        <li key={b}>
          {" "}
          <IntentLink
            href={`/uscis-receipt-blocks/${b}`}
            className="inline-flex min-h-11 items-center border-2 border-border bg-card px-4 font-mono font-bold hover:bg-tint"
          >
            {b}
          </IntentLink>
        </li>
      ))}
    </ul>
  );
}
