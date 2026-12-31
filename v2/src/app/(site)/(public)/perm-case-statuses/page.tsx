import type { ReactNode } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { IntentLink } from "@/components/ui/intent-link";
import { PhoneFold } from "@/components/ui/phone-fold";
import { SectionFold } from "@/components/ui/section-fold";
import { ArrowDownIcon, CaretDownIcon } from "@phosphor-icons/react/ssr";

import { FactRows } from "@/components/data/FactRows";
import { FinePrint } from "@/components/data/FinePrint";
import { OpenOnHash } from "@/components/legal/OpenOnHash";
import { JsonLdScript } from "@/components/seo/JsonLdScript";
import { UniversalCaseBox } from "@/components/search/UniversalCaseBox";
import { stageFromSlug } from "@/components/rfi/stageMeta";
import { formatAsOf } from "@/lib/dolFormat";
import { openGraphBase } from "@/lib/openGraphBase";
import {
  dictionaryAnchors,
  KIND_HEADING,
  LCA_STATUSES,
  SEASONAL_STATUSES,
  permStatusGroups,
  PWD_STATUSES,
  PERM_AT_A_GLANCE,
  statusAnchor,
  type FlagStatusEntry,
} from "@/lib/statusDictionary";
import { getStatusMeaning, statusFaq, type StatusMeaning } from "@/lib/permStatus";
import { FaqList } from "@/components/tools/FaqList";
import { getFAQPageSchema } from "@/lib/structuredData";
import { getLcaSummary } from "@/lib/db/lcaCases";
import { getSeasonalSummary } from "@/lib/db/seasonalCases";
import { getLiveCensus, statusTotalFrom } from "@/lib/db/liveCensus";
import { getPwdSummary } from "@/lib/db/pwdCases";
import { getSweepCoverage } from "@/lib/db/sweepCoverage";
import { getReviewStages } from "@/lib/db/rfi";
import { withSocialCard } from "@/lib/socialCard";
import { formatInt } from "@/lib/format";
import { caseStatusTint, CASE_STATUS_BAR, CASE_STATUS_FILL } from "@/lib/statusTone";
import { cn } from "@/lib/utils";
import { SITE_URL } from "@/lib/constants/site";
import { softFail } from "@/lib/softRead";
import { KeepWhole, keepWhole } from "@/components/ui/keep-whole";
import { FoldedFigures } from "@/components/ui/phone-table";
import { ScrollBox } from "@/components/ui/scroll-box";
import { PermStatusMore, stageAges, STATUS_LIMITS, type QueueShare } from "@/components/statuses/PermStatusMore";
import { PAGE_TITLE, SECTION_TITLE } from "@/lib/pageTitle";
import { StageClosingBox } from "@/components/tools/StageNextStep";
import { PagePicture } from "@/components/ui/page-picture";

/**
 * Every status word FLAG can show, with what it means, what the regulation
 * says about it, and how many cases carry it today.
 *
 * One page with an anchor per word, rather than a page per word: the reader
 * arrives with one status and leaves having seen the ones around it, which is
 * what "what happens next" needs. The PERM definitions are the same objects
 * the case page renders, so the two cannot drift. Counts are read from the
 * census doc the sweep writes, never computed on a render.
 */

// The meanings, not the lookup: "PERM case status" searches belong to /perm-case-status, which answers them (Search
// Console, Oct 28 2026: this page took some of them, low on the page, for almost no clicks). The title names the whole list
// and no single status: one status's meaning has its own guide (on hold, RFI issued, NORD issued), which ranks for it.
const TITLE = "What Each PERM and DOL Case Status Means";
const DESCRIPTION =
  "Every status DOL shows on a PERM, wage request or LCA case, from Analyst Review and Application On Hold to Certified: what it means and who acts next.";
const PATH = "/perm-case-statuses";

export const metadata: Metadata = withSocialCard({
  title: TITLE,
  description: DESCRIPTION,
  alternates: { canonical: "/perm-case-statuses" },
  openGraph: { ...openGraphBase, title: `${TITLE} | PERM Tracker`, description: DESCRIPTION, url: PATH },
}, "perm-case-statuses");

export const revalidate = 21600;

/**
 * A status's live count, as the row's number. The date sits once in the
 * section's opening line, not on every row.
 */
function Count({ n }: { n: number | null }) {
  if (n === null) return null;
  // Plain text: the row is the fold's toggle, and a link inside a toggle is a
  // control inside a control. The stage's list of cases is linked in the entry.
  return (
    <span className="font-heading text-xl font-bold tabular-nums sm:text-2xl">
      {formatInt(n)}
      <span className="sr-only">{n === 1 ? " case" : " cases"}</span>
    </span>
  );
}

/** A bar along the row's foot, in the status's colour: this status against the busiest in its group. */
function ShareBar({ n, max, status }: { n: number | null; max: number; status: string }) {
  if (!n || max <= 0) return null;
  return (
    <span
      aria-hidden="true"
      className={cn("absolute bottom-0 left-0 h-1.5", CASE_STATUS_BAR[caseStatusTint(status)])}
      style={{ width: `${Math.max(1.5, (n / max) * 100)}%` }}
    />
  );
}

/** The status's colour as a small chip before its name, the same soft fill as in the case tables. */
function ToneChip({ status }: { status: string }) {
  return (
    <span
      aria-hidden="true"
      className={cn("mt-1 size-3.5 shrink-0 border-2 border-border", CASE_STATUS_FILL[caseStatusTint(status)])}
    />
  );
}

/**
 * A program's banner (round 3, Oct 15 2026: the page read as one long list with
 * nothing between its parts). Ink across the column with the program's name in
 * white, its one-line context under it, and its statuses in one framed list.
 */
function ProgramSection({
  id,
  title,
  lede,
  foldLine,
  children,
}: {
  id: string;
  title: string;
  lede: ReactNode;
  /** The banner is the handle of its statuses, saying what's inside: shut at every width under PERM's own list. */
  foldLine?: string;
  children: ReactNode;
}) {
  const body = (
    <>
      <p className="mt-3 max-w-3xl text-base leading-relaxed text-muted-foreground">{lede}</p>{" "}
      <div className="mt-4 border-2 border-border bg-card shadow-hard-sm">{children}</div>
    </>
  );
  if (foldLine) {
    return (
      <section id={id} aria-labelledby={`${id}-title`} className="mt-3 scroll-mt-28 sm:mt-14">
        <PhoneFold
          anchored
          row
          shutOn="both"
          className="[&>summary>.fold-caret]:hidden sm:[&>summary]:py-2"
          title={
            <hgroup className="min-w-0 flex-1">
              <h2 id={`${id}-title`} className={SECTION_TITLE}>
                <span className="dark flex items-center gap-3 border-2 border-black bg-[#141414] px-5 py-4 text-foreground">
                  <span aria-hidden="true" className="size-3.5 shrink-0 bg-primary" />
                  <span>{keepWhole(title)}</span>{" "}
                  {/* The caret sits in the banner, on the title's line, in the banner's own colour. */}
                  <CaretDownIcon weight="bold" aria-hidden="true" className="ml-auto size-5 shrink-0 fold-caret" />
                </span>
              </h2>{" "}
              <p className="mt-2 text-base leading-snug">{foldLine}</p>
            </hgroup>
          }
        >
          {body}
        </PhoneFold>
      </section>
    );
  }
  return (
    <section id={id} aria-labelledby={`${id}-title`} className="mt-14 scroll-mt-28">
      <div className="dark flex items-center gap-3 border-2 border-black bg-[#141414] px-5 py-4 text-foreground">
        <span aria-hidden="true" className="size-3.5 shrink-0 bg-primary" />
        <h2 id={`${id}-title`} className={SECTION_TITLE}>
          {keepWhole(title)}
        </h2>
      </div>{" "}
      {body}
    </section>
  );
}

/** Each PERM group's band, coloured by what the group means for a case. */
const KIND_FILL: Record<keyof typeof KIND_HEADING, string> = {
  queue: "bg-soft-wait",
  action: "bg-soft-warn",
  appeal: "bg-soft-bad",
  decided: "bg-soft-good",
};

function Source({ cite, unsourced }: { cite?: { label: string; href: string } | null; unsourced?: string }) {
  return cite ? (
    <p className="mt-3 text-sm text-muted-foreground">
      Source:{" "}
      <a href={cite.href} rel="noopener noreferrer" className="link font-mono">
        {keepWhole(cite.label)}
      </a>
    </p>
  ) : (
    <p className="mt-3 text-sm text-muted-foreground">
      <span className="font-bold">No published definition.</span> {unsourced}
    </p>
  );
}

/** The first sentence and the rest; ". " so "656.40" is not a boundary. */
function splitLead(text: string): [string, string] {
  // "U.S. " is inside a sentence, never the end of the first one.
  let i = text.indexOf(". ");
  while (i >= 0 && text.slice(i - 3, i) === "U.S") i = text.indexOf(". ", i + 1);
  return i < 0 ? [text, ""] : [text.slice(0, i + 1), text.slice(i + 2)];
}

/** The four programs, in page order: the jump nav's doors and its grouped list. */
const PROGRAMS = [
  { id: "program-perm", program: "perm", label: "PERM" },
  { id: "program-wage", program: "pwd", label: "Wage requests" },
  { id: "program-lca", program: "lca", label: "H-1B LCAs" },
  { id: "program-h2", program: "seasonal", label: "H-2A, H-2B and CW-1" },
] as const;

/**
 * The page's answer, first: the statuses a PERM case most often shows, as one strip in the order a case meets them,
 * each in its status colour and each opening its own entry below, where its meaning, rule, clock and count are.
 */
function AtAGlance({ entries }: { entries: StatusMeaning[] }) {
  if (entries.length === 0) return null;
  return (
    <section aria-labelledby="at-a-glance" className="mt-10">
      <h2 id="at-a-glance" className={SECTION_TITLE}>
        Common PERM statuses at a glance
      </h2>{" "}
      <p className="mt-2 text-base leading-relaxed text-soft">
        In the order a case meets them. Tap one for what it means.
      </p>{" "}
      <ol className="mt-4 flex flex-col divide-y-2 divide-border border-2 border-border shadow-hard lg:flex-row lg:divide-x-2 lg:divide-y-0">
        {entries.map((m) => (
          <li key={m.status} className={cn("min-w-0 lg:flex-1", CASE_STATUS_FILL[caseStatusTint(m.status)])}>
            <a
              href={`#${statusAnchor(m.status)}`}
              className="flex h-full min-h-[52px] items-center justify-between gap-2 px-4 py-2 font-heading text-lg font-bold text-foreground underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary lg:min-h-28 lg:flex-col lg:items-start lg:justify-between lg:px-3 lg:py-3 lg:text-base"
            >
              <span>{keepWhole(m.label)}</span>{" "}
              <ArrowDownIcon aria-hidden="true" weight="bold" className="size-5 shrink-0" />
            </a>{" "}
          </li>
        ))}
      </ol>{" "}
      <OpenOnHash />
    </section>
  );
}

/**
 * ONE ENTRY, COLLAPSED TO ITS FIRST SENTENCE. Uncollapsed, this page is
 * almost all prose and buries the one status a reader came for. The status, its
 * FLAG string, its live count and one sentence stay visible; the rest, the
 * clock and the source open on demand and stay in the DOM for every crawler.
 * The anchor is on the <details> itself: the "Jump to a status" nav and the
 * DefinedTermSet @ids both point at it, and a fragment jump lands on the
 * visible row whether or not the browser auto-expands the body.
 */
function FlagEntry({ e, anchor, n, max }: { e: FlagStatusEntry; anchor: string; n: number | null; max: number }) {
  const [lead, rest] = splitLead(e.summary);
  return (
    <details id={anchor} className="group scroll-mt-28">
      <summary className="relative flex min-h-[44px] cursor-pointer list-none items-start justify-between gap-3 p-4 transition-colors hover:bg-tint focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary sm:p-5 [&::-webkit-details-marker]:hidden">
        <ToneChip status={e.status} />{" "}
        <span className="min-w-0 flex-1">
          <h3 className="flex flex-wrap items-baseline gap-x-2.5 gap-y-1">
            <span className="font-heading text-base font-bold">{keepWhole(e.label)}</span>{" "}
            <code className="text-sm text-muted-foreground">{e.status}</code>
          </h3>{" "}
          <span className="mt-1 block text-sm leading-relaxed text-soft">{keepWhole(lead)}</span>
        </span>{" "}
        <Count n={n} />{" "}
        <ShareBar n={n} max={max} status={e.status} />
        <CaretDownIcon className="mt-0.5 h-5 w-5 shrink-0 text-primary fold-caret" aria-hidden="true" />
      </summary>{" "}
      <div className="max-w-3xl border-t-2 border-border/40 px-4 pb-4 pt-3 sm:px-5 sm:pb-5">
        {rest ? <p className="text-sm leading-relaxed text-soft">{keepWhole(rest)}</p> : null}{" "}
        <Source cite={e.cite} unsourced={e.unsourced} />
      </div>
    </details>
  );
}

export default async function PermCaseStatusesPage() {
  const [census, sweep, pwd, lca, seasonal, reviewStages] = await Promise.all([
    getLiveCensus().catch(softFail("perm-case-statuses/page.getLiveCensus", null)),
    getSweepCoverage().catch(softFail("perm-case-statuses/page.getSweepCoverage", null)),
    getPwdSummary().catch(softFail("perm-case-statuses/page.getPwdSummary", null)),
    getLcaSummary().catch(softFail("perm-case-statuses/page.getLcaSummary", null)),
    getSeasonalSummary().catch(softFail("perm-case-statuses/page.getSeasonalSummary", null)),
    getReviewStages().catch(softFail("perm-case-statuses/page.getReviewStages", [])),
  ]);
  const ages = stageAges(reviewStages);
  const agesDay = ages.day ? formatAsOf(ages.day) : null;
  const permAsOf = sweep?.finishedOn ?? census?.asOf ?? null;
  const permCount = (status: string): number | null => (census ? statusTotalFrom(census.matrix, status) : null);
  const flagCount = (s: { byStatus: Record<string, number> } | null, status: string): number | null =>
    s ? (s.byStatus[status] ?? 0) : null;
  const programMax = (s: { byStatus: Record<string, number> } | null, list: readonly { status: string }[]): number =>
    Math.max(0, ...list.map((e) => flagCount(s, e.status) ?? 0));
  // A shut program's line: how many statuses it holds and the one most cases carry.
  const commonest = (list: readonly { status: string; label: string }[], s: { byStatus: Record<string, number> } | null): string => {
    const top = [...list].sort((a, b) => (flagCount(s, b.status) ?? 0) - (flagCount(s, a.status) ?? 0))[0];
    const n = top ? flagCount(s, top.status) : null;
    return top && n
      ? `${list.length} statuses. The most common is ${top.label}, ${formatInt(n)} cases.`
      : `${list.length} statuses, each with what it means and how many cases carry it.`;
  };

  const groups = permStatusGroups();
  // Every PERM case still waiting on a decision, for the analyst review row's live share.
  const pendingTotal = groups
    .filter((g) => g.kind !== "decided")
    .flatMap((g) => g.entries)
    .reduce((sum, m) => sum + (permCount(m.status) || 0), 0);
  const atReview = permCount("ANALYST REVIEW");
  const queue: QueueShare | null = atReview !== null && pendingTotal > 0 ? { n: atReview, total: pendingTotal } : null;
  const glance = PERM_AT_A_GLANCE.map((st) => getStatusMeaning(st)).filter((m): m is StatusMeaning => m !== null);
  // The questions people ask, answered from the glossary's own entries with the live share (statusFaq).
  const faqs = statusFaq(queue, permAsOf ? formatAsOf(permAsOf) : null);
  const anchors = dictionaryAnchors();
  const base = SITE_URL;
  const termSet = {
    "@context": "https://schema.org",
    "@type": "DefinedTermSet" as const,
    "@id": `${base}${PATH}`,
    name: "DOL FLAG case status vocabulary",
    description: DESCRIPTION,
    hasDefinedTerm: [
      ...groups.flatMap((g) =>
        g.entries.map((m) => ({
          "@type": "DefinedTerm" as const,
          "@id": `${base}${PATH}#${statusAnchor(m.status)}`,
          name: m.label,
          termCode: m.status,
          description: m.summary,
          inDefinedTermSet: `${base}${PATH}`,
        })),
      ),
      ...PWD_STATUSES.map((e) => ({
        "@type": "DefinedTerm" as const,
        "@id": `${base}${PATH}#pwd-${statusAnchor(e.status)}`,
        name: `${e.label} (prevailing wage request)`,
        termCode: e.status,
        description: e.summary,
        inDefinedTermSet: `${base}${PATH}`,
      })),
      ...LCA_STATUSES.map((e) => ({
        "@type": "DefinedTerm" as const,
        "@id": `${base}${PATH}#lca-${statusAnchor(e.status)}`,
        name: `${e.label} (H-1B LCA)`,
        termCode: e.status,
        description: e.summary,
        inDefinedTermSet: `${base}${PATH}`,
      })),
      ...SEASONAL_STATUSES.map((e) => ({
        "@type": "DefinedTerm" as const,
        "@id": `${base}${PATH}#h2-${statusAnchor(e.status)}`,
        name: `${e.label} (H-2A or H-2B)`,
        termCode: e.status,
        description: e.summary,
        inDefinedTermSet: `${base}${PATH}`,
      })),
    ],
  };

  return (
    <div className="mx-auto w-full max-w-7xl px-4 pb-12 sm:px-6 sm:pb-16">
      <div className="pt-10 sm:pt-12" />
      <JsonLdScript schema={termSet} />
      <JsonLdScript schema={getFAQPageSchema(faqs)} />
      <header>
        <PagePicture name="signpost" />{" "}
        <h1 className={PAGE_TITLE}>
          What each DOL case status means
        </h1>{" "}
        <p className="mt-4 max-w-2xl text-lg leading-relaxed text-muted-foreground">
          <KeepWhole>
            {"What each status DOL shows on a PERM, wage request, LCA, H-2A or H-2B case means, its rule, and how " +
              "many cases carry it today."}
          </KeepWhole>
        </p>
      </header>{" "}

      {/* Searches like "perm case status" and "dol case status" land here, and
          most of those people want their own case, so the lookup comes first
          (Search Console, Oct 2026). The same plain GET form as the case page. */}
      <UniversalCaseBox className="mt-8 max-w-2xl" source="status-dictionary" />{" "}

      {/* The answer before the lists: the statuses most readers arrive holding, a line each, each opening its full
          entry below. */}
      <AtAGlance entries={glance} />{" "}

      {/* Four doors, one per program, then every status behind one fold: the
          flat list of all of them was the first thing the page showed. */}
      <nav aria-label="Jump to a status" className="mt-8">
        <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {PROGRAMS.map((pr) => (
            <li key={pr.id}>
              <a
                href={`#${pr.id}`}
                className="flex min-h-[44px] items-center justify-between gap-3 border-2 border-border bg-card px-4 py-3 shadow-hard hover:bg-tint"
              >
                <span className="flex min-w-0 flex-col gap-0.5">
                  <span className="font-heading font-bold">{keepWhole(pr.label)}</span>{" "}
                  <span className="font-mono text-sm text-muted-foreground">
                    {anchors.filter((a) => a.program === pr.program).length} statuses
                  </span>
                </span>{" "}
                <ArrowDownIcon aria-hidden="true" weight="bold" className="size-5 shrink-0" />
              </a>{" "}
            </li>
          ))}
        </ul>{" "}
        <details className="group mt-3 bg-tint">
          <summary className="flex min-h-[44px] cursor-pointer list-none items-center justify-between gap-3 px-4 py-2.5 font-bold hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary [&::-webkit-details-marker]:hidden">
            Find one status
            <CaretDownIcon className="h-5 w-5 shrink-0 text-primary fold-caret" aria-hidden="true" />
          </summary>{" "}
          <div className="grid gap-6 border-t-2 border-border/40 p-4 sm:grid-cols-2 lg:grid-cols-4">
            {PROGRAMS.map((pr) => (
              <div key={pr.id}>
                <p className="text-sm font-bold">{keepWhole(pr.label)}</p>{" "}
                <ul className="mt-2 space-y-1.5 text-sm">
                  {anchors
                    .filter((a) => a.program === pr.program)
                    .map((a) => (
                      <li key={a.anchor}>
                        <a href={`#${a.anchor}`} className="link inline-flex min-h-11 items-center">
                          {keepWhole(a.label)}
                        </a>{" "}
                      </li>
                    ))}
                </ul>
              </div>
            ))}
          </div>
        </details>
      </nav>

      <ProgramSection
        id="program-perm"
        title="PERM (ETA-9089)"
        lede={
          <>
            Counts are cases in that status across every filing month
            {permAsOf ? `, as DOL showed them on ${formatAsOf(permAsOf)}` : ""}. A count says how common the state is
            and nothing about how long any one case stays in it.
            {census
              ? ""
              : " The counts are missing today: the daily census they come from couldn't be read or is more than eight days old."}
          </>
        }
      >
        {groups.map((g, gi) => (
          <div key={g.kind} className={gi > 0 ? "border-t-2 border-border" : undefined}>
            <div className={cn("border-b-2 border-border px-4 py-3 sm:px-5", KIND_FILL[g.kind])}>
              <h3 className="font-heading text-lg font-bold">{keepWhole(KIND_HEADING[g.kind].title)}</h3>{" "}
              <p className="mt-0.5 max-w-3xl text-sm leading-relaxed text-soft">{keepWhole(KIND_HEADING[g.kind].lede)}</p>
            </div>{" "}
            <div className="divide-y divide-border">
              {g.entries.map((m, _i, all) => {
                const groupMax = Math.max(0, ...all.map((x) => permCount(x.status) ?? 0));
                const anchor = statusAnchor(m.status);
                const stagePage = stageFromSlug(anchor) ? `/perm-rfi-audit/${anchor}` : undefined;
                const [lead, rest] = splitLead(m.summary);
                return (
                  <details key={m.status} id={anchor} className="group scroll-mt-28">
                    <summary className="relative flex min-h-[44px] cursor-pointer list-none items-start justify-between gap-3 p-4 transition-colors hover:bg-tint focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary sm:p-5 [&::-webkit-details-marker]:hidden">
                      <ToneChip status={m.status} />{" "}
                      <span className="min-w-0 flex-1">
                        <span className="flex flex-wrap items-baseline gap-x-2.5 gap-y-1">
                          <span className="font-heading text-base font-bold">{keepWhole(m.label)}</span>{" "}
                          <code className="text-sm text-muted-foreground">{m.status}</code>
                        </span>{" "}
                        <span className="mt-1 block text-sm leading-relaxed text-soft">{keepWhole(lead)}</span>
                      </span>{" "}
                      <Count n={permCount(m.status)} />{" "}
                      <ShareBar n={permCount(m.status)} max={groupMax} status={m.status} />
                      <CaretDownIcon className="mt-0.5 h-5 w-5 shrink-0 text-primary fold-caret" aria-hidden="true" />
                    </summary>{" "}
                    <div className="max-w-3xl border-t-2 border-border/40 px-4 pb-4 pt-3 sm:px-5 sm:pb-5">
                      {rest ? <p className="text-sm leading-relaxed text-soft">{keepWhole(rest)}</p> : null}{" "}
                      <PermStatusMore status={m.status} queue={queue} />{" "}
                      {stagePage && permCount(m.status) ? (
                        <p className="mt-2 text-sm">
                          <IntentLink href={stagePage} className="link inline-flex min-h-11 items-center">
                            List the cases at this stage
                          </IntentLink>
                        </p>
                      ) : null}{" "}
                      {m.deadline ? (
                        <p className="mt-2 text-sm leading-relaxed">
                          <b className="font-bold">The clock:</b> {m.deadline}
                        </p>
                      ) : null}{" "}
                      {m.action ? (
                        <p className="mt-2 text-sm leading-relaxed text-soft">
                          <b className="font-bold text-foreground">Who acts:</b> {m.action}
                        </p>
                      ) : null}{" "}
                      <Source cite={m.cite} unsourced="DOL's FLAG workflow uses the word and no section of 20 CFR 656 defines it." />
                    </div>
                  </details>
                );
              })}
            </div>
          </div>
        ))}
      </ProgramSection>

      <ProgramSection
        id="program-wage"
        foldLine={commonest(PWD_STATUSES, pwd)}
        title="Prevailing wage requests (ETA-9141)"
        lede={
          <>
            The wage request comes before the PERM and has its own review chain under 20 CFR 656.41.
            {pwd?.asOf
              ? ` Counts are from DOL's live index as of ${formatAsOf(pwd.asOf)}.`
              : " The counts are missing today: their summary couldn't be read."}
          </>
        }
      >
        <div className="divide-y divide-border">
          {PWD_STATUSES.map((e) => (
            <FlagEntry key={e.status} e={e} anchor={`pwd-${statusAnchor(e.status)}`} n={flagCount(pwd, e.status)} max={programMax(pwd, PWD_STATUSES)} />
          ))}
        </div>
      </ProgramSection>

      <ProgramSection
        id="program-lca"
        foldLine={commonest(LCA_STATUSES, lca)}
        title="H-1B labor condition applications (ETA-9035)"
        lede={
          <>
            An LCA is certified or returned within seven working days, so few are pending at any
            time.
            {lca?.asOf
              ? ` Counts are from DOL's live index as of ${formatAsOf(lca.asOf)}.`
              : " The counts are missing today: their summary couldn't be read."}
          </>
        }
      >
        <div className="divide-y divide-border">
          {LCA_STATUSES.map((e) => (
            <FlagEntry key={e.status} e={e} anchor={`lca-${statusAnchor(e.status)}`} n={flagCount(lca, e.status)} max={programMax(lca, LCA_STATUSES)} />
          ))}
        </div>
      </ProgramSection>

      <ProgramSection
        id="program-h2"
        foldLine={commonest(SEASONAL_STATUSES, seasonal)}
        title="H-2A and H-2B (ETA-9142A, ETA-9142B and their wage requests)"
        lede={
          <>
            Temporary farm and non-farm work, under 20 CFR part 655. Each entry says which of the three forms it
            appears on.
            {seasonal?.asOf
              ? ` Counts are from DOL's live index as of ${formatAsOf(seasonal.asOf)}.`
              : " The counts are missing today: their summary couldn't be read."}
          </>
        }
      >
        <div className="divide-y divide-border">
          {SEASONAL_STATUSES.map((e) => (
            <FlagEntry
              key={e.status}
              e={{ ...e, summary: `${e.summary} On: ${e.forms}.` }}
              anchor={`h2-${statusAnchor(e.status)}`}
              n={flagCount(seasonal, e.status)}
              max={programMax(seasonal, SEASONAL_STATUSES)}
            />
          ))}
        </div>
      </ProgramSection>

      {ages.rows.length > 0 ? (
        <section aria-labelledby="stage-ages" className="mt-14 max-sm:mt-0 max-w-3xl">
          <SectionFold foldOnWide headingId="stage-ages" title={"Where in a PERM case\u2019s life each status shows up"} line={`How old a waiting case usually is at each status${agesDay ? `, ${agesDay}` : ""}.`}>
          <p className="mt-3 text-base leading-relaxed text-soft">
            This counts every pending case{agesDay ? ` on ${agesDay}` : ""}.{" "}
            <Link href="/perm-rfi-audit" className="link">
              The RFI and audit page
            </Link>{" "}
            draws these stages in full.
          </p>{" "}
          <ScrollBox cue className="mt-4" label="How old a pending PERM case is at each status">
            <table className="w-full sm:min-w-[520px] border-2 border-border text-left text-base">
              <thead className="bg-tint">
                <tr>
                  <th scope="col" className="px-4 py-2">Status{" "}</th>
                  <th scope="col" className="px-4 py-2 text-right">Cases{" "}</th>
                  <th scope="col" className="px-4 py-2 text-right">Typical days since filing{" "}</th>
                  <th scope="col" className="px-4 py-2 max-sm:hidden">Middle 80%{" "}</th>
                </tr>
              </thead>
              <tbody>
                {ages.rows.map((r) => (
                  <tr key={r.status} className="border-t-2 border-border">
                    <th scope="row" className="px-4 py-0 font-bold">
                      <a href={`#${statusAnchor(r.status)}`} className="link inline-flex min-h-[44px] items-center">
                        {r.label}
                      </a>
                      <FoldedFigures across wrap className="pb-2 font-normal" items={[{ key: "range", label: "Middle 80%", value: `${formatInt(r.from)} to ${formatInt(r.to)} days` }]} />
                    {" "}</th>
                    <td className="px-4 py-2 text-right tabular-nums">{formatInt(r.cases)}{" "}</td>
                    <td className="px-4 py-2 text-right tabular-nums">{formatInt(r.median)}{" "}</td>
                    <td className="px-4 py-2 tabular-nums text-muted-foreground max-sm:hidden">
                      {formatInt(r.from)} to {formatInt(r.to)} days
                    {" "}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </ScrollBox>{" "}
          {/* What the table can and can't measure sits under it, folded. */}
          <FinePrint summary="What this measures, and what it doesn't" className="mt-4">
            <p>
              Each case is read once, so what can be measured is how old a case tends to be when it&apos;s found at a stage.
            </p>{" "}
            <p>
              The ladder holds for a mechanical reason: a case can&apos;t be at BALCA without first being filed, reviewed and
              denied. Read it as a map of where a status sits. It doesn&apos;t say how long a stage lasts.
            </p>
          </FinePrint>
          </SectionFold>
        </section>
      ) : null}

      <section aria-labelledby="status-limits" className="mt-14 max-sm:mt-0 max-w-3xl">
        <SectionFold foldOnWide headingId="status-limits" title={"What a status can\u2019t tell you"} line="It carries no date, and a count doesn't say how long a case stays.">
        <ul className="mt-3 list-disc space-y-2 pl-6 text-base leading-relaxed text-soft">
          {STATUS_LIMITS.map((line) => (
            <li key={line}>{line}{" "}</li>
          ))}
          <li>
            A status carries no date. Where an estimated decision window appears elsewhere on this site, it&apos;s graded
            against real decisions on{" "}
            <IntentLink href="/estimate-scorecard" className="link">
              the estimate scorecard
            </IntentLink>
            .
          </li>
        </ul>
        </SectionFold>
      </section>

      <section className="mt-14 max-w-3xl" aria-labelledby="status-faq">
        <h2 id="status-faq" className={SECTION_TITLE}>
          Questions people ask
        </h2>{" "}
        <div className="mt-4">
          <FaqList items={faqs} />
        </div>
      </section>

      <section className="mt-14 max-w-3xl">
        <h2 className={SECTION_TITLE}>Where these words come from</h2>{" "}
        <FactRows
          className="mt-4"
          rows={[
            { label: "DOL's search", body: "It shows one status per case and never explains it." },
            {
              label: "The regulations",
              body: <KeepWhole>{"They define the steps with a deadline: 20 CFR part 656 for PERM and wage requests, part 655 for LCAs, H-2A and H-2B."}</KeepWhole>,
            },
            { label: "The rest", body: "Workflow words, described here by what the workflow shows." },
          ]}
        />{" "}
        <p className="mt-4 text-base leading-relaxed text-soft">
          <Link href="/perm-case-status" className="link">
            Look up a case number
          </Link>{" "}
          to see its status, and to get an email when it changes. Or see every case at one review stage on{" "}
          <Link href="/perm-rfi-audit" className="link">
            the RFI and audit page
          </Link>
          .
        </p>
      </section>
      {/* The shared end of a data page: an email or a free account. */}
      <StageClosingBox stage="perm" source="data-page-end" className="mt-16 max-w-5xl" />
    </div>
  );
}
