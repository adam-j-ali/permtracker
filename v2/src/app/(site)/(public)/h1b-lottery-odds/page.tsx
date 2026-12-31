/**
 * H-1B cap lottery odds, year by year, from USCIS's own registration table,
 * and DHS's estimate of the odds by wage level under the weighted selection
 * that began with FY2027. Every figure is from `lib/h1bLottery.ts`, which
 * carries its sources and the date it was read.
 */

import { twoPlaces } from "@/components/data/linePath";
import { NextTool } from "@/components/tools/NextTool";
import { longDate } from "@convex/lib/months";
import type { Metadata } from "next";
import { Fragment } from "react";
import Link from "next/link";
import { IntentLink } from "@/components/ui/intent-link";

import { ChartHit } from "@/components/data/ChartHit";
import { ChartTips } from "@/components/data/ChartTips";
import { FinePrint } from "@/components/data/FinePrint";
import { JsonLdScript } from "@/components/seo/JsonLdScript";
import { getFAQPageSchema } from "@/lib/structuredData";
import { FaqList } from "@/components/tools/FaqList";
import { ToolPageFooter } from "@/components/tools/ToolPageFooter";
import { timesWord } from "@/lib/h1bLotteryCalc";
import {
  BENEFICIARY_CENTRIC_FROM,
  H1B_REGISTRATIONS,
  H1B_REGISTRATION_READ,
  H1B_REGISTRATION_REVISED,
  H1B_REGISTRATION_SOURCE,
  H1B_SEASON,
  WEIGHTED_ESTIMATE,
  WEIGHTED_FROM,
  perRegistrationRate,
  registrationsPerBeneficiary,
} from "@/lib/h1bLottery";
import { openGraphBase } from "@/lib/openGraphBase";
import { withSocialCard } from "@/lib/socialCard";
import { formatPercent } from "@/lib/format";
import { FoldedFigures } from "@/components/ui/phone-table";
import { ScrollBox } from "@/components/ui/scroll-box";
import { CaveatFold } from "@/components/ui/note";
import { StepBothSources } from "@/components/community/StepBothSources";
import { KeepWhole } from "@/components/ui/keep-whole";
import { PAGE_TITLE, SECTION_TITLE } from "@/lib/pageTitle";
import { PagePicture } from "@/components/ui/page-picture";
import { PhonePart } from "@/components/ui/phone-part";
import { SectionFold } from "@/components/ui/section-fold";
import { FoldCaret } from "@/components/data/Fold";

const TITLE = "H-1B Lottery Odds by Year";
const DESCRIPTION =
  "H-1B lottery odds for every cap year since FY2021, from USCIS's own registration counts, and DHS's estimate of the odds by wage level from FY2027.";
const PATH = "/h1b-lottery-odds";

// The lottery's counts are typed in (lib/h1bLottery), but the "both sources" block reads our check of DOL's H-1B
// filings, the reported cases and USCIS's medians. With no window the page was built once per release and kept those
// until the next one; a day is the longest it now waits, and the sweep, timelines and quarterly refreshes name it.
export const revalidate = 86400;

export const metadata: Metadata = withSocialCard({
  title: TITLE,
  description: DESCRIPTION,
  alternates: { canonical: PATH },
  openGraph: { ...openGraphBase, title: `${TITLE} | PERM Tracker`, description: DESCRIPTION, url: PATH },
}, "h1b-lottery-odds");

const FAQS = [
  {
    q: "What were the H-1B lottery odds for FY2026?",
    a: "USCIS selected 120,141 of 343,981 eligible registrations, about 35%. It counted roughly 339,000 unique beneficiaries, and almost all had a single registration (1.01 on average), so a beneficiary's chance was close to the registration rate.",
  },
  {
    q: "How does the weighted lottery work?",
    a: "From the FY2027 cap, a registration goes into the draw once for OEWS wage level I, twice for level II, three times for level III and four times for level IV. The level is the highest one the offered wage meets for the job's occupation and area. A beneficiary is still selected only once.",
  },
  {
    q: "What are my odds at my wage level?",
    a: "DHS estimated them in the final rule: about 15% at level I, 31% at level II, 46% at level III and 61% at level IV, against about 30% for everyone under the old random draw. That's DHS's estimate from past petitions, and it assumes employers keep their current wages. DHS worked it out before any weighted lottery had run, so it isn't a count from one.",
  },
  {
    q: "Why did the odds jump in FY2025?",
    a: "The lottery changed from drawing registrations to drawing people. Before FY2025, one person with several registrations had several chances. From FY2025 each unique beneficiary is entered once, and registrations for the same person fell from 408,891 in FY2024 to 47,314 in FY2025.",
  },
];

const USCIS = "https://www.uscis.gov/working-in-the-united-states";

/** The work roads that skip the lottery, as USCIS's pages describe them. */
const ROADS: { name: string; who: string; cap: string; files: string; links: { href: string; label: string }[] }[] = [
  {
    name: "A cap-exempt employer",
    who: "Jobs at universities, their affiliated nonprofits, and nonprofit or government research organizations.",
    cap: "None. These employers can file an H-1B at any time of year.",
    files: "The employer, with Form I-129.",
    links: [
      { href: "/h1b-cap-exempt-employers", label: "Employers that file outside the lottery" },
      { href: `${USCIS}/h-1b-specialty-occupations`, label: "USCIS on the H-1B" },
    ],
  },
  {
    name: "An O-1",
    who: "People with extraordinary ability in the sciences, arts, education, business or athletics, or achievement in film or television.",
    cap: "No yearly cap.",
    files: "A US employer or agent, with Form I-129. You can't file it yourself.",
    links: [
      { href: "/o1-visa-processing-time", label: "How long USCIS takes on one" },
      { href: `${USCIS}/temporary-workers/o-1-visa-individuals-with-extraordinary-ability-or-achievement`, label: "USCIS on the O-1" },
    ],
  },
  {
    name: "An L-1 transfer",
    who: "Generally, someone who worked for the company abroad for one continuous year in the last three, moving to its US office as a manager, executive or specialized knowledge worker.",
    cap: "No yearly cap.",
    files: "The employer, with Form I-129. Some have a blanket petition.",
    links: [
      { href: `${USCIS}/temporary-workers/l-1a-intracompany-transferee-executive-or-manager`, label: "USCIS on the L-1A" },
      { href: `${USCIS}/temporary-workers/l-1b-intracompany-transferee-specialized-knowledge`, label: "USCIS on the L-1B" },
    ],
  },
  {
    name: "A TN",
    who: "Citizens of Canada or Mexico with a prearranged job in a profession the USMCA lists.",
    cap: "No yearly cap.",
    files: "Canadians can ask at a port of entry with the employer's letter, or the employer files Form I-129. Mexicans apply for a visa at a US embassy or consulate.",
    links: [{ href: `${USCIS}/temporary-workers/tn-usmca-professionals`, label: "USCIS on the TN" }],
  },
  {
    name: "An E-3",
    who: "Australian nationals with a job offer in a specialty occupation.",
    cap: "10,500 a year, and a spouse or child doesn't count.",
    files: "The employer gets a Labor Condition Application. Inside the US, Form I-129 changes or extends your status.",
    links: [{ href: `${USCIS}/temporary-workers/e-3-specialty-occupation-workers-from-australia`, label: "USCIS on the E-3" }],
  },
  {
    name: "An H-1B1",
    who: "Citizens of Chile and Singapore in a specialty occupation.",
    cap: "1,400 a year for Chile and 5,400 for Singapore, set aside from the H-1B's 65,000.",
    files: "From abroad, you apply at a US consulate once the employer has a certified Labor Condition Application. Inside the US, Form I-129 asks for a change or extension of status.",
    links: [
      { href: "/guides/h-1b1-visa", label: "How the H-1B1 works" },
      { href: `${USCIS}/temporary-workers/h-1b-specialty-occupations/h-1b-cap-season`, label: "USCIS on the H-1B1 set-aside" },
      { href: "https://www.uscis.gov/i-129", label: "USCIS on Form I-129" },
    ],
  },
  {
    name: "STEM OPT",
    who: "F-1 students with a STEM degree whose employer uses E-Verify. It adds 24 months of practical training, which can carry you to next year's registration.",
    cap: "No yearly cap.",
    files: "You, with Form I-765, after your school's official recommends it. Your employer signs the Form I-983 training plan.",
    links: [
      { href: "/tools/cap-gap-calculator", label: "How OPT runs into an H-1B start" },
      { href: `${USCIS}/students-and-exchange-visitors/optional-practical-training-extension-for-stem-students-stem-opt`, label: "USCIS on STEM OPT" },
    ],
  },
];

/**
 * The year chart: eligible registrations as the frame, selected filled in. Drawn twice, each to its own width, so every
 * year fits a phone without a sideways scroll; the one that's hidden is out of the page for a screen reader too.
 */
function YearBars({ wide, className }: { wide: boolean; className: string }) {
  const years = H1B_REGISTRATIONS;
  const newest = years[years.length - 1]!;
  const titleId = wide ? "years-title" : "years-title-phone";
  const W = wide ? 720 : 300;
  const H = 240;
  const type = wide ? 16 : 14;
  const PAD = { l: 8, r: 8, t: 34, b: 34 };
  const max = Math.max(...years.map((y) => y.eligible));
  const slot = (W - PAD.l - PAD.r) / years.length;
  const bw = slot * (wide ? 0.62 : 0.74);
  const plotH = H - PAD.t - PAD.b;

  return (
    <svg viewBox={`0 0 ${W} ${H}`} className={`w-full text-foreground ${className}`} role="img" aria-labelledby={titleId}>
      <title id={titleId}>{`Eligible and selected H-1B registrations, FY${years[0]!.fy} to FY${newest.fy}`}</title>
      {years.map((y, i) => {
        const x = twoPlaces(PAD.l + i * slot + (slot - bw) / 2);
        const he = twoPlaces((plotH * y.eligible) / max);
        const hs = twoPlaces((plotH * y.selected) / max);
        return (
          <g key={y.fy}>
            <ChartHit
              tip={[
                `FY${y.fy}`,
                `${y.eligible.toLocaleString("en-US")} eligible registrations`,
                `${y.selected.toLocaleString("en-US")} selected, ${formatPercent(perRegistrationRate(y), 1)}`,
                `${y.multipleRegistrations.toLocaleString("en-US")} from people registered more than once`,
                y.uniqueBeneficiaries ? `About ${y.uniqueBeneficiaries.toLocaleString("en-US")} unique beneficiaries` : null,
              ]
                .filter(Boolean)
                .join("\n")}
              x={twoPlaces(PAD.l + i * slot)}
              width={twoPlaces(slot)}
              y={PAD.t}
              height={plotH}
            >
              {/* Eligible in the soft waiting yellow with its own edge,
                  selected in green inside it (round 3: no black or grey marks). */}
              <rect x={x} y={twoPlaces(H - PAD.b - he)} width={twoPlaces(bw)} height={he} className="fill-soft-wait stroke-data-warn" strokeWidth={2} />
              <rect x={x} y={twoPlaces(H - PAD.b - hs)} width={twoPlaces(bw)} height={hs} className="fill-chart-green stroke-data-good-ink" strokeWidth={2} />
            </ChartHit>
            <text x={twoPlaces(x + bw / 2)} y={twoPlaces(H - PAD.b - he - 10)} fontSize={type} textAnchor="middle" className="fill-foreground font-bold">
              {`${formatPercent(perRegistrationRate(y), 1)} `}
            </text>
            <text x={twoPlaces(x + bw / 2)} y={H - 10} fontSize={type} textAnchor="middle" className="fill-foreground">
              {wide ? `FY${y.fy} ` : `FY${String(y.fy).slice(2)} `}
            </text>
          </g>
        );
      })}
      <line x1={PAD.l} x2={W - PAD.r} y1={H - PAD.b} y2={H - PAD.b} className="stroke-foreground" strokeWidth={2} />
    </svg>
  );
}

export default function H1bLotteryOddsPage() {
  const years = H1B_REGISTRATIONS;
  const newest = years[years.length - 1]!;
  const newestRate = perRegistrationRate(newest);
  const perBen = registrationsPerBeneficiary(newest);

  const faqSchema = getFAQPageSchema(FAQS);

  return (
    <div className="mx-auto w-full max-w-5xl px-4 pb-12 sm:px-6 sm:pb-16">
      <div className="pt-10 sm:pt-12" />
      <JsonLdScript schema={faqSchema} />

      <header>
        <PagePicture name="calculator" />{" "}
        <h1 className={PAGE_TITLE}><KeepWhole>{"H-1B lottery odds, year by year"}</KeepWhole></h1>{" "}
        <p className="mt-4 max-w-2xl text-lg leading-relaxed text-muted-foreground">
          <KeepWhole>
            {"Your odds by year: how many H-1B registrations USCIS got and picked, and how wage now weighs the draw."}
          </KeepWhole>
        </p>{" "}
        <NextTool href="/tools/h1b-lottery-odds-calculator">Work out my odds for a job</NextTool>
      </header>

      <section className="mt-10 bg-sage p-6 sm:p-8 border-2 shadow-hard border-border" aria-labelledby="latest" data-answer="">
        <p className="text-sm font-semibold text-muted-foreground">FY{newest.fy} cap</p>{" "}
        <h2 id="latest" className="mt-2 font-heading text-4xl font-bold leading-tight tabular-nums sm:text-5xl">
          {formatPercent(newestRate, 1)}
        </h2>{" "}
        <p className="mt-1 font-heading text-xl font-bold">of eligible registrations selected</p>{" "}
        {/* The count and its source stay open under the figure; what the rate counts is folded. */}
        <p className="mt-4 max-w-3xl text-base leading-relaxed text-soft">
          {newest.selected.toLocaleString("en-US")} of {newest.eligible.toLocaleString("en-US")}, from USCIS&apos;s own
          table.
        </p>{" "}
        <FinePrint summary="What this rate counts" className="mt-1">
          <p>
            {newest.uniqueBeneficiaries && perBen
              ? `USCIS counted about ${newest.uniqueBeneficiaries.toLocaleString("en-US")} unique beneficiaries, with ${perBen.toFixed(2)} registrations each on average, so one person's chance was close to this rate. `
              : ""}
            The FY{WEIGHTED_FROM} lottery was the first weighted by wage. USCIS hasn&apos;t added it to its table (last revised{" "}
            {longDate(H1B_REGISTRATION_REVISED)}).
          </p>
        </FinePrint>

        <ChartTips label="Eligible and selected H-1B registrations by fiscal year" className="mt-6" scroll="">
          <YearBars wide={false} className="sm:hidden" />{" "}
          <YearBars wide className="hidden sm:block" />
        </ChartTips>{" "}
        <p className="mt-3 text-base text-soft">
          Yellow, the whole bar: eligible registrations. Green, the part inside it: selected. The share above each bar is selected over eligible.
        </p>{" "}
        <FinePrint summary="Why the repeat registrations drop away" className="mt-1">
          <p>
            From FY
            {BENEFICIARY_CENTRIC_FROM} USCIS drew people, where before it drew registrations, which is why the FY2024 pile of
            repeat registrations disappears.
          </p>
        </FinePrint>
      </section>

      <section className="mt-12" aria-labelledby="weighted">
        <h2 id="weighted" className={SECTION_TITLE}>
          From FY{WEIGHTED_FROM}, the odds depend on the wage
        </h2>{" "}
        <p className="mt-2 max-w-3xl text-base leading-relaxed text-soft">
          A registration now enters the draw once at OEWS wage level I and up to four times at level IV. DHS estimated
          what that does to one beneficiary&apos;s chance, in the final rule, before the first weighted lottery ran:
        </p>{" "}
        <div className="mt-5 bg-sage p-6 sm:p-8 border-2 shadow-hard border-border">
          <ChartTips label="DHS's estimated chance at each wage level">
          <ul className="space-y-4">
            {WEIGHTED_ESTIMATE.levels.map((l) => (
              <Fragment key={l.level}>
                {" "}
                <li
                  data-tip={`Level ${l.level}\n${l.percent.toFixed(1)}% estimated chance\nEntered in the draw ${timesWord(l.entries)}\n${WEIGHTED_ESTIMATE.randomPercent}% under the random draw`}
                  className="grid grid-cols-[5.5rem_1fr_4.5rem] items-center gap-3 [&>*]:min-w-0"
                >
                  <span className="font-heading text-lg font-bold">Level {l.level}</span>{" "}
                  <span className="relative block h-8 border-input bg-background border" aria-hidden="true">
                    <span className="absolute inset-y-0 left-0 bg-chart-green" style={{ width: `${l.percent}%` }} />
                    {/* The random-draw benchmark in blue, so it reads against the green bars. */}
                    <span
                      className="absolute inset-y-0 border-l-2 border-dashed border-data-info-ink"
                      style={{ left: `${WEIGHTED_ESTIMATE.randomPercent}%` }}
                    />
                  </span>{" "}
                  <span className="text-right font-bold tabular-nums">{l.percent.toFixed(1)}%</span>
                </li>
              </Fragment>
            ))}
          </ul>
          </ChartTips>{" "}
          <p className="mt-4 text-base text-soft">
            Blue dashed line: {WEIGHTED_ESTIMATE.randomPercent}%, DHS&apos;s figure for everyone under the random draw. Its
            estimate ({WEIGHTED_ESTIMATE.citation}) assumes employers keep their wages and pools the two caps. DHS
            notes it may understate selections at higher levels.{" "}
            <Link href="/tools/h1b-lottery-odds-calculator" className="link">
              Work out the level and the odds for one job
            </Link>
            .
          </p>
        </div>
      </section>

      <section className="mt-12" aria-labelledby="table">
        <h2 id="table" className={SECTION_TITLE}>
          USCIS&apos;s counts, year by year
        </h2>{" "}
        <details className="group/fold mt-2">
          <summary className="link inline-flex min-h-11 cursor-pointer list-none items-center gap-1.5 text-base font-bold [&::-webkit-details-marker]:hidden">
            Every count, as a table <FoldCaret />
          </summary>{" "}
        <ScrollBox cue label="USCIS's lottery figures, by fiscal year" className="mt-2 border-t-2 border-[var(--object-border)]">
          <table className="w-full text-left text-base sm:min-w-[720px]">
            <thead className="border-b-2 border-border bg-sage">
              <tr>
                <th scope="col" className="px-3 max-[359px]:px-1.5 py-3 font-bold">Cap year{" "}</th>
                <th scope="col" className="px-3 max-[359px]:px-1.5 py-3 font-bold">Selected share{" "}</th>
                <th scope="col" className="px-3 max-[359px]:px-1.5 py-3 font-bold">Selected{" "}</th>
                <th scope="col" className="px-3 max-[359px]:px-1.5 py-3 font-bold max-sm:hidden">Registrations{" "}</th>
                <th scope="col" className="px-3 max-[359px]:px-1.5 py-3 font-bold max-sm:hidden">Eligible{" "}</th>
                <th scope="col" className="px-3 max-[359px]:px-1.5 py-3 font-bold max-sm:hidden">One per person{" "}</th>
                <th scope="col" className="px-3 max-[359px]:px-1.5 py-3 font-bold max-sm:hidden">Several per person{" "}</th>
              </tr>
            </thead>
            <tbody className="tabular-nums">
              {[...years].reverse().map((y) => (
                <tr key={y.fy} className="border-b border-border last:border-b-0 max-sm:[&>td]:align-top">
                  <th scope="row" className="px-3 max-[359px]:px-1.5 py-3 font-bold max-sm:align-top min-[360px]:max-sm:w-1/2">
                    FY{y.fy}{" "}
                    <FoldedFigures across
                      wrap
                      className="font-normal"
                      items={[
                        { key: "total", label: "Registrations", value: y.total.toLocaleString("en-US") },
                        { key: "eligible", label: "Eligible", value: y.eligible.toLocaleString("en-US") },
                        { key: "sole", label: "One per person", value: y.soleRegistrations.toLocaleString("en-US") },
                        { key: "multiple", label: "Several per person", value: y.multipleRegistrations.toLocaleString("en-US") },
                      ]}
                    />
                  </th>
                  <td className="px-3 max-[359px]:px-1.5 py-3 font-bold">{formatPercent(perRegistrationRate(y), 1)}{" "}</td>
                  <td className="px-3 max-[359px]:px-1.5 py-3">{y.selected.toLocaleString("en-US")}{" "}</td>
                  <td className="px-3 max-[359px]:px-1.5 py-3 max-sm:hidden">{y.total.toLocaleString("en-US")}{" "}</td>
                  <td className="px-3 max-[359px]:px-1.5 py-3 max-sm:hidden">{y.eligible.toLocaleString("en-US")}{" "}</td>
                  <td className="px-3 max-[359px]:px-1.5 py-3 max-sm:hidden">{y.soleRegistrations.toLocaleString("en-US")}{" "}</td>
                  <td className="px-3 max-[359px]:px-1.5 py-3 max-sm:hidden">{y.multipleRegistrations.toLocaleString("en-US")}{" "}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </ScrollBox>{" "}
        </details>{" "}
        <p className="mt-3 text-base text-soft">
          From USCIS&apos;s{" "}
          <a href={H1B_REGISTRATION_SOURCE} className="link" rel="noopener" target="_blank">
            <KeepWhole>{"H-1B electronic registration page"}</KeepWhole>
          </a>
          , last revised {longDate(H1B_REGISTRATION_REVISED)}, read {longDate(H1B_REGISTRATION_READ)}. Eligible leaves out duplicates,
          registrations deleted before the period closed, invalid passports and failed payments. The selected count is
          USCIS&apos;s total for the year.
        </p>
      </section>

      <section className="mt-12" aria-labelledby="after-registration">
        <SectionFold headingId="after-registration" title="After your employer registers you" line={`The FY${H1B_SEASON.fy} season, step by step`}>
        <p className="mt-2 max-w-2xl text-base text-soft">
          <KeepWhole>
            {`The FY${H1B_SEASON.fy} season, step by step. A registration that isn't picked stays "Submitted", because ` +
              "USCIS can pick more later. It tells the rest only once the cap is reached."}
          </KeepWhole>
        </p>{" "}
        {/* The season as one line with a mark a date: down the page on a phone, across it on a wide screen. */}
        <ol className="mt-4 grid grid-cols-1 max-lg:pl-4 lg:grid-cols-4 lg:pt-4 [&>*]:min-w-0">
          {H1B_SEASON.steps.map((st, i) => (
            <li key={st.when} className="relative border-l-4 border-border pb-5 pl-6 last:pb-0 lg:border-l-0 lg:border-t-4 lg:pb-0 lg:pr-4 lg:pl-0 lg:pt-6">
              <span aria-hidden="true" className="absolute -left-[18px] top-0 flex size-8 items-center justify-center border-2 border-input bg-card font-mono text-base font-bold lg:-top-[18px] lg:left-0">
                {i + 1}
              </span>{" "}
              <p className="font-mono text-sm font-bold">{st.when}</p>{" "}
              <h3 className="mt-1 font-bold">{st.what}</h3>{" "}
              <p className="mt-1 text-base text-soft">{st.detail}</p>{" "}
            </li>
          ))}
        </ol>{" "}
        <p className="mt-3 max-w-3xl text-base leading-relaxed">
          <KeepWhole>
            {`USCIS has since reached the FY${H1B_SEASON.fy} cap. On ${longDate(H1B_SEASON.read)} its page gave no ` +
              `dates for FY${H1B_SEASON.fy + 1} yet. An H-1B petition can't be filed more than six months before the job ` +
              "starts, so a job starting October 1 can't have one before April 1 in any year."}
          </KeepWhole>
        </p>{" "}
        <p className="mt-2 text-base text-soft">
          Read on {longDate(H1B_SEASON.read)} from{" "}
          <a href={H1B_REGISTRATION_SOURCE} className="link" rel="noopener" target="_blank"><KeepWhole>{"USCIS\u2019s H-1B registration page"}</KeepWhole></a>
          ,{" "}
          <a href={H1B_SEASON.capSeasonPage} className="link" rel="noopener" target="_blank">its cap season page</a>{" "}and{" "}
          <a href={H1B_SEASON.rule} className="link" rel="noopener" target="_blank">8 CFR 214.2(h)</a>.
        </p>
        </SectionFold>
      </section>{" "}

      {/* What the reader can do if the lottery passes them by: each road outside it, side by side, with who it's
          for, its yearly cap and who files. Who and how are from USCIS's own pages; the caps are the statute's: 8 U.S.C.
          1184(g) limits the H-1B, the H-1B1 (g)(8), the E-3 (g)(11) and the H-2B, and no other road here. Read Dec 22 2026. */}
      <section className="mt-12" aria-labelledby="not-selected">
        <h2 id="not-selected" className={SECTION_TITLE}>
          Not selected?
        </h2>{" "}
        <p className="mt-2 max-w-2xl text-base text-muted-foreground"><KeepWhole>{"The lottery only decides cap-subject H-1Bs. None of these go through it."}</KeepWhole></p>{" "}
        <ul className="mt-4 grid grid-cols-1 sm:grid-cols-2 sm:gap-3 [&>*]:min-w-0">
          {ROADS.map((r) => (
            <li key={r.name} className="sm:border-2 sm:border-[var(--object-border)] sm:bg-card sm:p-4 sm:shadow-hard">
              <PhonePart title={r.name} row className="max-sm:!mt-0">
              <div className="max-sm:pb-3">
              <h3 className="font-bold max-sm:sr-only"><KeepWhole>{r.name}</KeepWhole></h3>{" "}
              <dl className="mt-2 space-y-2 text-base">
                {(
                  [
                    ["Who it's for", r.who],
                    ["Yearly cap", r.cap],
                    ["Who files", r.files],
                  ] as const
                ).map(([term, detail]) => (
                  <div key={term}>
                    <dt className="text-sm font-bold text-muted-foreground">{term}{" "}</dt>{" "}
                    <dd><KeepWhole>{detail}</KeepWhole>{" "}</dd>
                  </div>
                ))}
              </dl>{" "}
              <ul className="mt-2 flex flex-wrap gap-x-4">
                {r.links.map((l) => (
                  <li key={l.href}>
                    {l.href.startsWith("/") ? (
                      <IntentLink href={l.href} className="link inline-flex min-h-11 items-center font-semibold"><KeepWhole>{l.label}</KeepWhole></IntentLink>
                    ) : (
                      <a href={l.href} className="link inline-flex min-h-11 items-center font-semibold" rel="noopener" target="_blank">
                        <KeepWhole>{l.label}</KeepWhole>
                      </a>
                    )}{" "}
                  </li>
                ))}
              </ul>
              </div>
              </PhonePart>
            </li>
          ))}
        </ul>{" "}
        <p className="mt-3 text-base text-soft">Read on {longDate("2026-12-22")} from USCIS&apos;s pages, with the yearly caps from <a href="https://www.law.cornell.edu/uscode/text/8/1184" className="link" rel="noopener" target="_blank">the statute, 8 U.S.C. 1184(g)</a>.</p>
      </section>{" "}

      <CaveatFold title="What this can't tell you" className="mt-12">
        <ul className="mt-3 list-disc space-y-2 pl-5 text-base leading-relaxed text-soft">
          <li>
            Your own odds. They depend on your wage level and on how many registrations came in at each level, which USCIS
            hasn&apos;t published for FY{WEIGHTED_FROM}. The percentages above are DHS&apos;s estimate. They aren&apos;t a count.
          </li>{" "}
          <li>How the FY{WEIGHTED_FROM} lottery turned out. USCIS&apos;s table stops at FY{newest.fy}.</li>{" "}
          <li>
            How many of a year&apos;s selections came in a second round. The table gives the year&apos;s total and doesn&apos;t
            split it.
          </li>{" "}
          <li>
            Anything about cap-exempt jobs. Employers such as universities and their affiliated nonprofits and research
            organizations file outside the lottery under INA 214(g)(5).
          </li>{" "}
          <li>Whether a selected registration becomes an approved petition. Selection only lets the employer file.</li>
        </ul>
      </CaveatFold>

      <StepBothSources here="/h1b-lottery-odds" groups={["h1b"]} />{" "}
      <section className="mt-12">
        <h2 className={SECTION_TITLE}>FAQs</h2>{" "}
        <FaqList items={FAQS} />
      </section>

      <ToolPageFooter
        guide={{ href: "/blog/h1b-offers-after-the-weighted-lottery", label: "The middle H-1B offer rose 13% after the weighted lottery" }}
        currentHref={PATH}
        reading={[
          { href: "/tools/h1b-lottery-odds-calculator", label: "H-1B lottery odds for a job", note: "the level an offer meets, and DHS's estimate at it" },
          { href: "/tools/wage-levels", label: "Wage levels for a job", note: "the four OEWS levels the weighted lottery uses, from DOL" },
          { href: "/lca-wages", label: "H-1B wages by occupation", note: "what certified LCAs offered, from DOL's disclosure files" },
          { href: "/tools/h1b-six-year-limit", label: "H-1B six-year limit", note: "how long H-1B status can run, and what extends it" },
        ]}
      />
    </div>
  );
}
