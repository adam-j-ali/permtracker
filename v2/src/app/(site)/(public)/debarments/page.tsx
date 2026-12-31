import type { Metadata } from "next";
import { SectionFold } from "@/components/ui/section-fold";
import { PhoneFold } from "@/components/ui/phone-fold";
import { MoreText } from "@/components/data/MoreText";
import { IntentLink } from "@/components/ui/intent-link";
import { ScalesIcon } from "@phosphor-icons/react/ssr";
import { FinePrint } from "@/components/data/FinePrint";
import { DateTimeline } from "@/components/data/DateTimeline";
import { BarRows } from "@/components/data/BarRows";

import { DataProvenance } from "@/components/data/DataProvenance";
import { ToolPageFooter } from "@/components/tools/ToolPageFooter";
import { DebarmentBrowser } from "@/components/debarments/DebarmentBrowser";
import { openGraphBase } from "@/lib/openGraphBase";
import {
  PROGRAM_LABEL,
  getDebarmentsSummary,
  isActive,
  phase,
  listDebarments,
  type Debarment,
  type DebarmentProgram,
} from "@/lib/db/debarments";
import { withSocialCard } from "@/lib/socialCard";
import { enforcementTotals } from "@/lib/enforcement/actions";
import { debarredDays, isPermanent } from "@/lib/debarred";
import { formatInt } from "@/lib/format";
import { shortDate } from "@convex/lib/months";
import { KeepWhole, keepWhole } from "@/components/ui/keep-whole";
import { CARD_TITLE, PAGE_TITLE } from "@/lib/pageTitle";
import { easternDay } from "@convex/lib/time";
import { PagePicture } from "@/components/ui/page-picture";
import { ShareLine } from "@/components/updates/ShareLine";

/**
 * DOL's debarment lists, as published.
 *
 * Four programs, two sources: OFLC's program-debarments PDF (PERM, H-2A,
 * H-2B) and the Wage and Hour Division's H-1B page. A debarment is the
 * formal, dated answer to "who may not file", the question readers ask
 * whenever an employer's filings are in the news. The rows are
 * DOL's words and dates; the page adds only whether the period contains
 * today. Expired rows stay, marked, because a list that forgets is not a
 * record.
 */

const TITLE = "Debarred PERM and H-1B Employers and Agents";
const DESCRIPTION =
  "DOL's debarment lists in one place: every employer, attorney and agent barred from PERM, H-1B, H-2A or H-2B filings, with the period and the violation.";

export const metadata: Metadata = withSocialCard({
  title: TITLE,
  description: DESCRIPTION,
  alternates: { canonical: "/debarments" },
  openGraph: { ...openGraphBase, title: `${TITLE} | PERM Tracker`, description: DESCRIPTION, url: "/debarments" },
}, "debarments");

// The lists move a few times a year; the ingest runs daily and this page
// follows it within a working day.
export const revalidate = 21600;

const ORDER: DebarmentProgram[] = ["perm", "h1b", "h2a", "h2b"];
/** "2026-09-11" to "Sep 11, 2026"; anything else prints as given. */
const day = (iso: string) => shortDate(iso) ?? iso;

/** The bars in force today, drawn: by program, and by the year each ends. A permanent one has no end year. */
function InForce({ all, today }: { all: readonly Debarment[]; today: string }) {
  const inForce = all.filter((d) => isActive(d, today));
  const years = new Map<string, number>();
  for (const d of inForce) {
    const year = isPermanent(d.endDate) ? "Permanent" : d.endDate.slice(0, 4);
    years.set(year, (years.get(year) ?? 0) + 1);
  }
  if (inForce.length === 0) return null;
  const programs = ORDER.map((program) => ({
    program,
    name: PROGRAM_LABEL[program].split(" (")[0]!,
    n: inForce.filter((d) => d.program === program).length,
    listed: all.filter((d) => d.program === program).length,
  }));
  return (
    <div className="mt-6 grid max-w-3xl grid-cols-1 gap-6 sm:grid-cols-2 [&>*]:min-w-0" data-answer="">
      <div>
        <h2 className="text-base font-bold">In force today, by program</h2>{" "}
        <BarRows
          className="mt-2"
          label="Debarments in force today, by program"
          rows={programs.map((r) => ({ key: r.program, label: keepWhole(r.name), value: r.n, text: `${formatInt(r.n)} of ${formatInt(r.listed)}`, tone: "blue" }))}
        />
      </div>{" "}
      <div>
        <h2 className="text-base font-bold">The year each ends</h2>{" "}
        <BarRows
          className="mt-2"
          label="Debarments in force today, by the year the bar ends"
          // A letter sorts after a digit, so "Permanent" comes last.
          rows={[...years.keys()].sort().map((y) => ({ key: y, label: y, value: years.get(y)!, text: formatInt(years.get(y)!), tone: "blue" }))}
        />
      </div>
    </div>
  );
}

export default async function DebarmentsPage() {
  const [all, summary] = await Promise.all([listDebarments(), getDebarmentsSummary()]);
  const today = easternDay();
  const byProgram = new Map<DebarmentProgram, Debarment[]>();
  for (const d of all) byProgram.set(d.program, [...(byProgram.get(d.program) ?? []), d]);
  const active = all.filter((d) => isActive(d, today)).length;
  // Counted, not assumed: a debarment whose start date has not arrived is
  // neither in force nor ended, and must never be described as ended.
  const upcoming = all.filter((d) => phase(d, today) === "upcoming").length;
  const totals = enforcementTotals();
  // The bars in force on the line under the list, the soonest to end first. Names come from the same read as the list's.
  const lasting = all.filter((d) => isPermanent(d.endDate)).length;
  const bars = all
    .filter((d) => isActive(d, today) && !isPermanent(d.endDate))
    .sort((a, b) => a.endDate.localeCompare(b.endDate) || a.entity.localeCompare(b.entity))
    .map((d) => ({
      key: `${d.program}-${d.entity}-${d.startDate}`,
      label: d.entity,
      from: d.startDate,
      to: d.endDate,
      text: `${PROGRAM_LABEL[d.program].split(" (")[0]}, ${debarredDays(d.startDate, d.endDate)}`,
    }));

  return (
    <div className="mx-auto w-full max-w-5xl px-4 pb-16 pt-10 sm:px-6 sm:pb-24 sm:pt-14">
      <PagePicture name="gavel" />{" "}
      <h1 className={PAGE_TITLE}>
        Debarments: who DOL won&apos;t accept a filing from
      </h1>{" "}
      <p className="mt-5 max-w-3xl text-lg leading-relaxed text-soft">
        Employers, attorneys and agents DOL has barred from a program, and whether each bar is in
        force today.
      </p>{" "}

      {all.length === 0 ? (
        <p className="mt-10 bg-tint p-5 text-base border-2 border-border">
          <KeepWhole>
            {"The lists haven't been read yet. The daily ingest reads DOL's program-debarments document and the " +
              "H-1B page. Until it has run, the originals are at"}
          </KeepWhole>{" "}
          <a href="https://www.dol.gov/agencies/eta/foreign-labor/program-debarments" className="link" rel="noopener" target="_blank">
            dol.gov (OFLC)
          </a>{" "}
          and{" "}
          <a href="https://www.dol.gov/agencies/whd/immigration/h1b/debarment" className="link" rel="noopener" target="_blank">
            dol.gov (Wage and Hour)
          </a>
          .
        </p>
      ) : (
        <>
          <InForce all={all} today={today} />{" "}
          <p className="mt-6 max-w-3xl text-base leading-relaxed text-soft" data-answer="">
            {formatInt(active)} debarments in force today of {formatInt(all.length)} on the lists
            {upcoming > 0
              ? `, and ${formatInt(upcoming)} ${upcoming === 1 ? "that has" : "that have"} been ordered but ${upcoming === 1 ? "has" : "have"} not begun`
              : ""}
            .
          </p>{" "}
          <MoreText gist="As DOL publishes them, with each list's date." className="mt-1">
            <p className="text-base leading-relaxed text-soft">
              {"Each is listed as DOL publishes it, with the violation in DOL's words."}
              {summary?.pdfDate ? ` OFLC's document was last modified ${day(summary.pdfDate)}.` : ""}
              {keepWhole(summary?.h1bEffective ? ` The H-1B list is effective as of ${day(summary.h1bEffective)}.` : "")}
            </p>
          </MoreText>{" "}
          {/* The answer as one line for a chat, its day and this page typed out. */}
          <PhoneFold phoneOnly plain className="mt-2" title={<span className="font-bold">Share this count</span>}>
          <ShareLine
            className="mt-2"
            quiet
            line={`${day(today)}: ${formatInt(active)} debarments in force of ${formatInt(all.length)} on DOL's lists. permtracker.app/debarments`}
            day={today}
            event="answer_line_shared"
          />
          </PhoneFold>{" "}
          <IntentLink
            href="/debarments/settlements"
            className="mt-6 flex max-w-3xl items-start gap-3 border-2 border-border bg-tint p-4 hover:bg-sage focus-visible:ring-2 focus-visible:ring-primary"
          >
            <ScalesIcon className="mt-0.5 size-6 shrink-0" aria-hidden="true" />
            <span>
              <span className="block font-heading text-lg font-bold">Settlements and suspensions these lists don&apos;t show</span>{" "}
              <span className="block text-base text-soft">
                {`${totals.settlements} Justice Department settlements with visa sponsors since ${shortDate(totals.first)}, and the Cloudera agreement to file no PERM for 24 months, each beside DOL's record for the company.`}
              </span>
            </span>
          </IntentLink>{" "}
          <DebarmentBrowser
            rows={all.map((d) => ({ ...d, phase: phase(d, today) }))}
            sections={ORDER.map((program) => ({
              program,
              label: PROGRAM_LABEL[program],
              sourceUrl:
                byProgram.get(program)?.[0]?.sourceUrl ??
                (program === "h1b"
                  ? "https://www.dol.gov/agencies/whd/immigration/h1b/debarment"
                  : "https://www.dol.gov/agencies/eta/foreign-labor/program-debarments"),
              emptyNote:
                program === "h1b" && !summary?.h1bEffective
                  ? "Shows after our next read of the Wage and Hour page."
                  : "No entries on DOL's list.",
            }))}
          />{" "}
          {bars.length > 0 ? (
            <section className="mt-12" aria-labelledby="bars-title">
              <SectionFold headingId="bars-title" headingClass="" foldOnWide title="Bars in force, start to end" line={`${formatInt(bars.length)} bars with a last day, the soonest ${shortDate(bars[0]!.to)}.`}>
              <div className="mt-4">
                <DateTimeline rows={bars} today={today} noun="bars" label="Bars in force, soonest to end first" />
              </div>{" "}
              {lasting > 0 ? (
                <p className="mt-2 text-base text-soft">
                  {`${formatInt(lasting)} more ${lasting === 1 ? "is" : "are"} permanent, with no last day to draw.`}
                </p>
              ) : null}
            </SectionFold>
            </section>
          ) : null}
        </>
      )}{" "}

      <section className="mt-10 max-w-3xl">
        <h2 className={CARD_TITLE}>What a debarment is, and is not</h2>{" "}
        {/* The regulation behind the list, on demand. The rows above are what
            a reader came for; this stays in the DOM for search either way. */}
        <FinePrint summary="The rule, and what this page doesn't count as one" className="mt-3">
        <p className="mt-3 text-base leading-relaxed text-soft">
          <KeepWhole>
            {"Under 20 CFR 656.31(f), DOL may debar an employer, attorney or agent from PERM for up to three years " +
              "for conduct the regulation lists, including a pattern of failing to comply with audits. A bar under " +
              "the H-2B rules reaches further: for its length DOL takes no labor certification or LCA from that " +
              "party in any program (20 CFR 655.73(i)). A " +
              "debarment is a decision DOL has made and published. A case on hold or under audit isn't one, and " +
              "this site keeps the two apart. Employer and law-firm pages carry a notice when a name on these " +
              "lists matches theirs."}
          </KeepWhole>
        </p>{" "}
        <p className="mt-3 text-base leading-relaxed text-soft">
          <KeepWhole>
            {"Wage and Hour Division debarments arise from its own H-1B, H-2A and H-2B investigations, and the " +
              "H-2A list also carries plea and settlement agreements from criminal cases. The violation column " +
              "says which. A Farm Labor Contractor listing is a separate register at the Wage and Hour Division " +
              "and isn't reproduced here."}
          </KeepWhole>
        </p>
        </FinePrint>
      </section>{" "}

      <DataProvenance datasets={["debarments"]} />

      <ToolPageFooter
        guide={{ href: "/guides/employer-barred-from-perm", label: "My employer can't file PERM: what it means for my green card" }}
        currentHref="/debarments"
        reading={[
          { href: "/perm-employers/under-review", label: "Employers under review", note: "whose PERM cases are on hold, at RFI or under appeal" },
          { href: "/policy-changes", label: "Policy changes", note: "every Federal Register rule and notice on the record" },
          { href: "/perm-rfi-audit", label: "RFIs, audits and appeals", note: "the stages before a decision, measured" },
        ]}
      />
    </div>
  );
}
