/**
 * /uscis-receipt-blocks/IOE0936 and /uscis-receipt-blocks/IOE093661: a receipt range that isn't a block
 * (convex/lib/receiptSlices.ts, Dec 16 2026), from 7 characters (1,000,000 numbers) to 12 (ten). Its answer first, as a
 * block's page gives it: the cases by status and form, the share approved, the forms side by side, the newest moves and
 * its list of numbers; then the ranges one character narrower and wider.
 *
 * A range inside a block is complete when its block was checked number by number, and is counted from its own cases
 * (getSliceCases). A range wider than a block mixes blocks checked in full with sampled ones, says how many of each, and
 * offers to check the rest; it's counted from its blocks' stored counts (getSliceBlockMixes), never row by row.
 *
 * Search engines: a wide range holding enough cases is indexed like a block; a range inside a block isn't, and its links
 * aren't followed, so crawlers don't walk the millions of narrower ranges.
 */

import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import type { ReactElement } from "react";

import { DataProvenance } from "@/components/data/DataProvenance";
import { keepWhole } from "@/components/ui/keep-whole";
import { CaveatBox } from "@/components/ui/note";
import { PagedTable } from "@/components/ui/paged-table";
import { BlockApprovalDays } from "@/components/uscis/BlockApprovalDays";
import { BlockFollowAndCheck } from "@/components/uscis/BlockFollowAndCheck";
import { BlockSearch } from "@/components/uscis/BlockSearch";
import { BlockStatusChooser } from "@/components/uscis/BlockStatusChooser";
import { SampleMoves } from "@/components/uscis/SampleMoves";
import { SliceCheckRequest } from "@/components/uscis/SliceCheckRequest";
import { SliceSteps } from "@/components/uscis/SliceSteps";
import { yearNotStarted } from "@convex/lib/receiptBlocks";
import { sliceTrail, type ParsedSlice } from "@convex/lib/receiptSlices";
import { CrumbData } from "@/components/seo/CrumbData";
import { blockDaysView, datedApprovals, formDays, NO_BLOCK_DAYS } from "@/lib/blockDays";
import { readBlockDays } from "@/lib/db/blockDays";
import {
  getBlockMoves,
  getSampleMeta,
  getSliceBlockFigures,
  getSliceBlockMixes,
  getSliceCases,
} from "@/lib/db/uscisSample";
import { formatAsOf } from "@/lib/dolFormat";
import { formatShareOf, formatInt } from "@/lib/format";
import { openGraphBase } from "@/lib/openGraphBase";
import { PAGE_TITLE, SECTION_TITLE } from "@/lib/pageTitle";
import { sliceCoverage, sumBlockMixes, type SliceCoverage, type SliceFigures } from "@/lib/receiptSliceFigures";
import { softFail } from "@/lib/softRead";
import { withSocialCard } from "@/lib/socialCard";
import {
  BLOCK_FORM_MIN,
  blockFormChoices,
  blockShareLine,
  blockStatusMix,
  numberOrderNote,
  paperBlockWords,
  type BlockMix,
} from "@/lib/uscisSample";
import { PagePicture } from "@/components/ui/page-picture";
import { IntentLink } from "@/components/ui/intent-link";

/** A share as the site prints one, an exact none as "0%". */
const share = (n: number, total: number) => (n <= 0 || total <= 0 ? "0%" : formatShareOf(n, total));
const groupN = (mix: BlockMix, key: string) => mix.groups.find((g) => g.key === key)?.n ?? 0;
const HEAD_NUMBER = "px-4 py-2 text-right";
const GROUP_HEADS = { approved: "Approved", denied: "Denied", rfe: "Evidence request", waiting: "Still waiting" } as const;

/** The range's figures: its own cases inside a block, its blocks' stored counts when it holds several. */
async function figuresOf(slice: ParsedSlice): Promise<{ figures: SliceFigures; asOf: string | null }> {
  if (slice.kind === "wide") {
    const stored = await getSliceBlockMixes(slice.prefix);
    return { figures: sumBlockMixes(slice, stored.byBlock), asOf: stored.as_of };
  }
  const [own, meta] = await Promise.all([getSliceCases(slice.prefix), getSampleMeta()]);
  return { figures: own ?? { byForm: {}, pieces: {}, byBlock: {}, total: 0 }, asOf: meta?.as_of ?? null };
}

function sliceDescription(slice: ParsedSlice): string {
  return `How the cases among the ${formatInt(slice.size)} USCIS receipt numbers that start ${slice.prefix} are moving: how many are approved, denied or waiting, form by form.`;
}

export async function sliceMetadata(slice: ParsedSlice): Promise<Metadata> {
  const title = `USCIS Receipts Starting ${slice.prefix}: Case Statuses`;
  const description = sliceDescription(slice);
  const path = `/uscis-receipt-blocks/${slice.prefix}`;
  // A wide range is indexed like a block once it holds enough cases; a range inside a block never is, nor followed.
  const robots =
    slice.kind === "wide"
      ? (await figuresOf(slice)).figures.total >= BLOCK_FORM_MIN
        ? undefined
        : { index: false, follow: true }
      : { index: false, follow: false };
  return withSocialCard(
    {
      title,
      description,
      alternates: { canonical: path },
      openGraph: { ...openGraphBase, title: `${title} | PERM Tracker`, description, url: path },
      ...(robots ? { robots } : {}),
    },
    "uscis-receipt-blocks",
  );
}

/** How much of the range was checked number by number, in a line. */
function coverageWords(slice: ParsedSlice, c: SliceCoverage): string {
  if (slice.kind !== "wide") {
    return c.complete
      ? `Every number in block ${slice.block} was checked, so these count every case here.`
      : `Not every number in block ${slice.block} has been checked yet, so these are the cases found so far.`;
  }
  if (c.complete) return c.blocks === 1 ? "Its block was checked in full, so these count every case." : `All ${c.blocks} blocks checked in full, so these count every case.`;
  if (!c.walked.length) return `None of its ${c.blocks} blocks has been checked in full yet, so these are a sample.`;
  return `${c.walked.length} of ${c.blocks} blocks checked in full, the rest a sample.`;
}

/** The range's page, drawn by the route's page (page.tsx) once its name reads as a range and not a block. */
export async function slicePage(slice: ParsedSlice): Promise<ReactElement> {
  const { prefix } = slice;
  const [{ figures, asOf }, blockFigures, moves, approvals] = await Promise.all([
    figuresOf(slice),
    // Whether its blocks were checked in full: a failed read throws, so the page never says "a sample" by mistake.
    getSliceBlockFigures(prefix),
    getBlockMoves(prefix).catch(softFail("getBlockMoves", [])),
    // A range inside a block has its days as its block does; a wider one mixes blocks whose days start apart.
    slice.block ? readBlockDays(prefix, slice.block) : null,
  ]);
  const coverage = sliceCoverage(slice, blockFigures, figures.byBlock);
  const complete = coverage.complete;
  const choices = blockFormChoices(figures.byForm);
  const daysView = complete ? blockDaysView(approvals, choices.map((c) => c.key)) : NO_BLOCK_DAYS;
  const hasCases = figures.total > 0;
  if (!hasCases && yearNotStarted(slice.prefix)) notFound();
  const online = slice.series === "online";
  const paper = online ? null : paperBlockWords(slice.block ?? slice.blocks[0] ?? "");
  const orderNote = numberOrderNote(prefix);
  const forms = Object.entries(figures.byForm)
    .filter(([form]) => form !== "")
    .map(([form, list]) => ({ form, mix: blockStatusMix(list) }))
    .filter((f) => f.mix.total > 0)
    .sort((a, b) => b.mix.total - a.mix.total || a.form.localeCompare(b.form));
  const lead = forms.find((f) => f.form === "I-485") ?? forms[0];
  const path = `/uscis-receipt-blocks/${prefix}`;
  const first = slice.blocks[0];
  const lastBlock = slice.blocks[slice.blocks.length - 1];
  const where =
    slice.kind === "wide"
      ? slice.blocks.length === 1
        ? `They're block ${first}.`
        : `They span blocks ${first} to ${lastBlock}.`
      : `They're part of block ${slice.block}.`;

  return (
    <div className="mx-auto w-full max-w-7xl px-4 pb-12 sm:px-6 sm:pb-16">
      <CrumbData path={path} name={`USCIS receipts starting ${prefix}`} />
      <div className="pt-10 sm:pt-12" />
      <nav aria-label="Wider ranges">
        <ol className="flex flex-wrap items-baseline gap-x-2 text-base">
          <li>
            <IntentLink href="/uscis-receipt-blocks" className="link inline-flex min-h-11 items-center">
              USCIS receipt blocks
            </IntentLink>
          </li>{" "}
          {sliceTrail(prefix).map((p) => (
            <li key={p} className="flex items-baseline gap-x-2">
              {" "}
              <span aria-hidden="true">/</span>{" "}
              <IntentLink href={`/uscis-receipt-blocks/${p}`} className="link inline-flex min-h-11 items-center font-mono">
                {p}
              </IntentLink>
            </li>
          ))}
        </ol>
      </nav>{" "}
      <header className="mt-3">
        <PagePicture name="queue" />{" "}
        <h1 className={PAGE_TITLE}>
          USCIS receipts starting <span className="font-mono">{prefix}</span>
        </h1>{" "}
        <p className="mt-4 max-w-2xl text-lg leading-relaxed text-muted-foreground">
          {`How the cases among the ${formatInt(slice.size)} receipt numbers that start ${prefix} are moving${asOf ? `, ${formatAsOf(asOf)}` : ""}. ${where}`}
          {paper ? ` They're ${paper.where}.` : ""}
          {orderNote ? ` ${orderNote}` : ""}
        </p>
      </header>{" "}
      <div className="mt-6 max-w-3xl border-l-4 border-chart-blue bg-card p-4 text-base leading-relaxed">
        <p className="font-semibold">{coverageWords(slice, coverage)}</p>{" "}
        {slice.block ? (
          <p className="mt-2">
            <IntentLink href={`/uscis-receipt-blocks/${slice.block}`} className="link inline-flex min-h-11 items-center"><span>See block {slice.block}</span></IntentLink>
          </p>
        ) : null}
      </div>{" "}
      <div className="mt-6 max-w-3xl border-2 border-border bg-tint p-4 sm:p-5">
        <BlockSearch />
      </div>

      {hasCases && asOf ? (
        <section className="mt-8" aria-labelledby="card-title">
          <h2 id="card-title" className="sr-only">
            Every case&apos;s status in {prefix}
          </h2>{" "}
          <BlockStatusChooser
            block={prefix}
            asOf={asOf}
            every={complete}
            choices={choices}
            lines={Object.fromEntries(choices.map((c) => [c.key, blockShareLine(prefix, asOf, c.mix, { every: complete }, c, datedApprovals(formDays(daysView.days, c.key)))]))}
            blockCases={complete ? figures.total : undefined}
            blockNumbers={slice.size}
            estimated={false}
            noun="range"
            days={daysView.days}
          />{" "}
          {coverage.toWalk.length && slice.kind === "wide" ? (
            <SliceCheckRequest blocks={coverage.toWalk} others={coverage.walked.length > 0} />
          ) : null}{" "}
          {slice.block ? <BlockFollowAndCheck block={slice.block} again={coverage.toWalk.length === 0} source="uscis-slice-page" /> : null}
        </section>
      ) : (
        <div className="mt-8 max-w-2xl border-2 border-border bg-card p-5 text-base leading-relaxed">
          <p>{asOf ? "The sample has no cases in this range yet." : "The sample's first figures aren't in yet."}</p>
        </div>
      )}

      {hasCases ? (
        <section className="mt-8" aria-labelledby="answer-title">
          <h2 id="answer-title" className="sr-only">
            The range at a glance
          </h2>{" "}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 [&>*]:min-w-0">
            {lead ? (
              <div className="border-2 border-border bg-card p-5">
                <p className="text-sm font-bold text-muted-foreground">{keepWhole(lead.form)} cases approved</p>{" "}
                <p className="mt-2 font-heading text-5xl font-bold leading-none tabular-nums">
                  {share(groupN(lead.mix, "approved"), lead.mix.total)}
                </p>{" "}
                <p className="mt-2 text-base">
                  {formatInt(groupN(lead.mix, "approved"))} of {formatInt(lead.mix.total)} checked.{" "}
                  {complete ? "Every number here was checked, so this is an exact count." : "Not every number here was checked, so this describes the cases found so far."}
                </p>
              </div>
            ) : null}{" "}
            <div className="border-2 border-border bg-card p-5">
              <p className="text-sm font-bold text-muted-foreground">{complete ? "Cases counted" : "Cases checked so far"}</p>{" "}
              <p className="mt-2 font-heading text-5xl font-bold leading-none tabular-nums">{formatInt(figures.total)}</p>{" "}
              <p className="mt-2 text-base">
                {forms.length
                  ? `Across ${forms.length} ${forms.length === 1 ? "form" : "forms"}, each case counted at its newest status.`
                  : "Each case counted at its newest status."}
              </p>{" "}
              <p className="mt-3 text-base">
                <IntentLink href={`/uscis-receipt-blocks/${prefix}/numbers`} className="link inline-flex min-h-11 items-center"><span>See each number checked that starts {prefix}</span></IntentLink>
              </p>
            </div>
          </div>
        </section>
      ) : null}

      {forms.length ? (
        <section className="mt-10" aria-labelledby="forms-title">
          <h2 id="forms-title" className={SECTION_TITLE}>
            Each form in {prefix}
          </h2>{" "}
          <PagedTable
            className="mt-4"
            label={`Each form in ${prefix}`}
            tableClassName="w-full min-w-[560px] border-2 border-border text-left text-base"
            headClassName="bg-tint"
            noun="forms"
            columns={[
              { label: "Form", className: "px-4 py-2", keys: forms.map((f) => f.form) },
              { label: complete ? "Cases" : "Checked", className: HEAD_NUMBER, keys: forms.map((f) => f.mix.total), descending: true },
              ...(["approved", "denied", "rfe", "waiting"] as const).map((group) => ({
                label: GROUP_HEADS[group],
                className: HEAD_NUMBER,
                keys: forms.map((f) => groupN(f.mix, group) / f.mix.total),
                descending: true,
              })),
            ]}
            rows={forms.map((f) => (
              <tr key={f.form} className="border-t-2 border-border">
                    <th scope="row" className="px-4 py-2 font-mono font-bold">{keepWhole(f.form)}{" "}</th>
                    <td className="px-4 py-2 text-right tabular-nums">{formatInt(f.mix.total)}{" "}</td>
                    <td className="px-4 py-2 text-right tabular-nums">{share(groupN(f.mix, "approved"), f.mix.total)}{" "}</td>
                    <td className="px-4 py-2 text-right tabular-nums">{share(groupN(f.mix, "denied"), f.mix.total)}{" "}</td>
                    <td className="px-4 py-2 text-right tabular-nums">{share(groupN(f.mix, "rfe"), f.mix.total)}{" "}</td>
                    <td className="px-4 py-2 text-right tabular-nums">{share(groupN(f.mix, "waiting"), f.mix.total)}{" "}</td>
                  </tr>
            ))}
          />
        </section>
      ) : null}

      {hasCases ? <SampleMoves moves={moves} /> : null}{" "}
      <BlockApprovalDays block={prefix} {...daysView} />

      <SliceSteps slice={slice} cases={figures.pieces} walked={coverage.walked} />

      <section className="mt-10 max-w-3xl" aria-label="About these figures">
        <CaveatBox>
          <p className="text-base leading-relaxed">
            {complete
              ? "Every number in this range was checked, so these are exact counts of its cases. "
              : "Not every number in this range has been checked, and the ones that were aren't a random draw from it, so these counts describe the cases checked so far. "}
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
