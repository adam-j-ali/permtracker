import type { Metadata } from "next";
import { NextTool } from "@/components/tools/NextTool";
import { MoreText } from "@/components/data/MoreText";
import Link from "next/link";
import { IntentLink } from "@/components/ui/intent-link";
import { Fragment } from "react";

import { SectionNext } from "@/components/board/perm/BoardParts";
import { PageSection } from "@/components/data/PageSection";
import { RowsFilter } from "@/components/data/RowsFilter";
import { KeepWhole, keepWhole } from "@/components/ui/keep-whole";
import { NewTabLink } from "@/components/ui/new-tab-link";
import { CrumbData } from "@/components/seo/CrumbData";
import { FEE_GROUPS, type FeeRow } from "@/lib/filingFees";
import { formatAsOf } from "@/lib/dolFormat";
import { formatDollars } from "@/lib/format";
import { openGraphBase } from "@/lib/openGraphBase";
import { PAGE_TITLE, SECTION_TITLE } from "@/lib/pageTitle";
import { FEE_SCHEDULE } from "@/lib/perm";
import { withSocialCard } from "@/lib/socialCard";
import { feeWords, type FeeLine } from "@/lib/uscisFormFacts";
import { PagePicture } from "@/components/ui/page-picture";
import { AnswerShare } from "@/components/updates/AnswerShare";

/**
 * "USCIS filing fees": every form's fee in one table, paper beside online. The green card fees page adds up one
 * employment case; a form's own page has its fee among the form's other facts. This is the one place to find a form's
 * fee without knowing its page, and to compare them. No figure is typed here: src/lib/filingFees.ts reads the one
 * fee record, and each row names USCIS's entry for the form and the day it was read.
 */

const PATH = "/uscis-filing-fees";
const NAME = "USCIS filing fees";
const TITLE = "USCIS Filing Fees by Form, Paper and Online";
const DESCRIPTION = `What USCIS charges to file each form, on paper and online, from its fee schedule (Form G-1055, edition ${FEE_SCHEDULE.edition}), each with its source.`;

export const metadata: Metadata = withSocialCard(
  {
    title: TITLE,
    description: DESCRIPTION,
    alternates: { canonical: PATH },
    openGraph: { ...openGraphBase, title: `${TITLE} | PERM Tracker`, description: DESCRIPTION, url: PATH },
  },
  "green-card-fees",
);

export const dynamic = "force-static";

const S = FEE_SCHEDULE;

/** The day most fees were last read, said once at the top; a row read on another day says its own. */
const READ = (() => {
  const days = FEE_GROUPS.flatMap((g) => g.rows.map((r) => r.read));
  const times = (day: string) => days.filter((d) => d === day).length;
  return days.reduce((a, b) => (times(b) > times(a) ? b : a));
})();

const NEXT = [
  { href: "/tools/which-uscis-form", label: "Which form do I need" },
  { href: "/uscis-form-editions", label: "Which edition of each form USCIS takes" },
  { href: "/tools/green-card-fees", label: "Add up the fees for a green card through a job" },
  { href: "/premium-processing", label: "Premium processing: the days each fee buys" },
  { href: "/tools/asylum-clock", label: "Every asylum fee, and when you can apply for a work permit" },
  { href: "/uscis-processing-times", label: "How long USCIS takes on each form" },
] as const;

function FeeCells({ line }: { line: FeeLine }) {
  return (
    <>
      <td className="py-2 pr-3 text-right font-bold tabular-nums">{formatDollars(line.paper)}{" "}</td>
      <td className="py-2 text-right font-bold tabular-nums">
        {line.online === undefined ? <span className="text-sm font-normal text-soft">Not listed</span> : formatDollars(line.online)}{" "}
      </td>
    </>
  );
}

function FormRows({ row }: { row: FeeRow }) {
  // The general fee sits on the form's own line; a fee for one kind of filing gets a line that names it.
  const general = row.lines.find((l) => !l.what);
  const named = row.lines.filter((l) => l.what);
  return (
    <Fragment>
      <tr data-row={row.form} className="border-t-2 border-border align-top">
        <th scope="row" colSpan={general ? 1 : 3} className="pt-2 pr-3 text-left font-normal">
          {row.href ? (
            <Link href={row.href} className="link inline-flex min-h-11 items-center text-lg font-bold">
              <KeepWhole>{row.form}</KeepWhole>
            </Link>
          ) : (
            <b className="text-lg">{keepWhole(row.form)}</b>
          )}{" "}
        </th>
        {general ? <FeeCells line={general} /> : null}
      </tr>
      {/* Its own row the width of the table: beside two price columns a phone squeezed the name and the source. */}
      <tr data-row={row.form}>
        <td colSpan={3} className="pb-2">
          <span className="block">{keepWhole(row.name)}</span>{" "}
          {row.plus ? <span className="mt-1 block text-sm text-soft">{keepWhole(row.plus)}</span> : null}{" "}
          <span className="block text-sm text-soft">
            <NewTabLink href={row.source} className="min-h-11">
              <KeepWhole>{`${row.form} on USCIS's schedule`}</KeepWhole>
            </NewTabLink>
            {row.read === READ ? null : `, read ${formatAsOf(row.read)}`}
          </span>{" "}
        </td>
      </tr>
      {named.map((l) => (
        <tr key={l.what} data-row={row.form} className="align-top">
          <th scope="row" className="py-2 pl-4 pr-3 text-left font-normal">
            {keepWhole(l.what!)}{" "}
          </th>
          <FeeCells line={l} />
        </tr>
      ))}
    </Fragment>
  );
}

export default function UscisFilingFeesPage() {
  const i485 = { paper: S.i485Adult, online: S.i485AdultOnline };
  const i130 = { paper: S.i130Paper, online: S.i130Online };
  const n400 = { paper: S.n400Paper, online: S.n400Online };
  const answer = `The I-485 costs an adult ${feeWords(i485)}. The I-130 is ${feeWords(i130)}, and the N-400 is ${feeWords(n400)}.`;
  return (
    <div className="mx-auto w-full max-w-7xl px-4 pb-12 sm:px-6 sm:pb-16">
      <div className="pt-10 sm:pt-12" />
      <CrumbData path={PATH} name={NAME} />
      <header>
        <PagePicture name="coins" />{" "}
        <h1 className={PAGE_TITLE}>{NAME}</h1>{" "}
        <p className="mt-4 max-w-2xl text-lg leading-relaxed" data-answer="">
          {keepWhole(answer)}
        </p>{" "}
        <AnswerShare line={answer} path="/uscis-filing-fees" />{" "}
        <MoreText gist={`From USCIS's fee schedule, edition ${S.edition}. Check its page before you pay.`} className="mt-3">
          <p className="text-base leading-relaxed text-muted-foreground">
            {keepWhole("Every fee below is from USCIS's own ")}
            <NewTabLink inline href={S.source}>fee schedule</NewTabLink>
            {keepWhole(`, Form G-1055, edition ${S.edition}, read ${formatAsOf(READ)}. USCIS can change a fee, so check its page before you pay.`)}
          </p>
        </MoreText>
      </header>{" "}
      <NextTool href="/tools/green-card-fees">Add up what you&apos;d pay</NextTool>{" "}
      <SectionNext label="Follow by email" steps={[{ href: "/uscis-case-status", label: "Email me when my receipt's status changes" }]} />{" "}
      <nav aria-label="Fees by kind of form" className="mt-6">
        <ul className="flex flex-wrap gap-2">
          {FEE_GROUPS.map((g) => (
            <li key={g.id}>
              <a href={`#${g.id}`} className="inline-flex min-h-11 items-center border-2 border-border bg-card px-3 font-semibold hover:bg-tint">
                {g.title}
              </a>{" "}
            </li>
          ))}
        </ul>
      </nav>{" "}
      <RowsFilter
        listId="fees"
        label="Find a form"
        placeholder="N-400 or work permit"
        noun="forms"
        className="mt-6"
        groups={FEE_GROUPS.map((g) => ({
          id: g.id,
          title: g.title,
          rows: g.rows.map((r) => ({ key: r.form, find: [r.form, r.name, ...r.lines.map((l) => l.what ?? "")].join(" ") })),
        }))}
      />{" "}
      <table id="fees" className="mt-6 w-full max-w-4xl text-base">
        <caption className="sr-only">{`Every form's USCIS filing fee, on paper and online, edition ${S.edition}`}{" "}</caption>
        <thead>
          <tr className="border-b-2 border-border">
            <th scope="col" className="py-2 pr-3 text-left font-bold">Form{" "}</th>
            <th scope="col" className="w-20 py-2 pr-3 text-right font-bold sm:w-32">Paper{" "}</th>
            <th scope="col" className="w-20 py-2 text-right font-bold sm:w-32">Online{" "}</th>
          </tr>
        </thead>
        {FEE_GROUPS.map((g) => (
          <tbody key={g.id} data-row-group={g.id}>
            <tr>
              <th id={g.id} scope="rowgroup" colSpan={3} className="scroll-mt-24 pb-3 pt-8 text-left">
                <h2 className={SECTION_TITLE}>{g.title}</h2>{" "}
              </th>
            </tr>
            {g.rows.map((r) => (
              <FormRows key={r.form} row={r} />
            ))}
          </tbody>
        ))}
      </table>{" "}
      <p className="mt-4 max-w-3xl text-sm leading-relaxed text-soft">
        {"“Not listed” means we found no online fee for that filing on the schedule. A lawyer's fee, a medical exam and a consulate's visa fee aren't USCIS filing fees, so they aren't here."}
      </p>{" "}
      <PageSection id="next" title="Where to go next">
        <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {NEXT.map((l) => (
            <li key={l.href}>
              <IntentLink href={l.href} className="object flex min-h-[44px] items-center p-4 font-semibold hover:bg-tint">
                <KeepWhole>{l.label}</KeepWhole>
              </IntentLink>{" "}
            </li>
          ))}
        </ul>
      </PageSection>
    </div>
  );
}
