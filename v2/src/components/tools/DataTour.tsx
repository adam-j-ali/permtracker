"use client";

import { Fragment } from "react";
import { IntentLink } from "@/components/ui/intent-link";
import { ArrowRightIcon } from "@phosphor-icons/react/ssr";

import { ListPages } from "@/components/ui/list-pages";
import { PhoneFold } from "@/components/ui/phone-fold";
import { BarRows } from "@/components/data/BarRows";
import { TrendChip } from "@/components/data/FigureRow";
import { Sparkline } from "@/components/data/Sparkline";
import { StageBand } from "@/components/scroll/StageBand";
import type { TourReading } from "@/components/tools/tourReadings";
import { readTrend } from "@/lib/figureTrend";
import { STOP } from "@/lib/roadStops";
import { GROUPS, SECTIONS, type DataGroup } from "@/lib/siteMap";
import { cn } from "@/lib/utils";
import { keepWhole } from "@/components/ui/keep-whole";

/**
 * The hub's (/today) groups as bands, one after another: each lists the group's pages straight from the site map (the
 * same list the Data menu and the data rail draw, so the three can't drift) beside a preview of the group's main page,
 * drawn from that page's own figures (tourReadings.ts): its question, the answer verdict first, its figure and the
 * day it was true. A group whose figures couldn't be read shows its question alone, never an old picture.
 *
 * Each calculator is listed once on the page, here in its step's band; the calculators index links to the whole set.
 *
 * Two bands to a page, a light one and an ink one: all of them at once ran the page past nineteen screens. Every band
 * stays in the served page, and a link to one band opens the page that holds it.
 *
 * A client component: the page's data holds the readings, not every band and link drawn from the site map.
 */

// `id` is the band's anchor, kept from the captures it once showed so a saved link still lands on its band.
const BANDS: Record<DataGroup, { id: string; lead: string; href: string; question: string }> = {
  "Your case": {
    id: "data-cases",
    lead: "Look a case up by its number, or find it by the employer's name, for PERM, wage requests, H-1B LCAs and the seasonal visas, and plan every step to the green card.",
    href: "/perm-case-status",
    question: "Where does my PERM case stand?",
  },
  "Wage request": {
    id: "data-pwd",
    lead: "Every wage request DOL holds, the month it's deciding now, and DOL's four wage levels for a job and a place.",
    href: "/pwd-cases",
    question: STOP.pwd!.question,
  },
  Recruitment: {
    id: "data-recruitment",
    lead: "Where employers advertise and how long before filing they start, from DOL's own record of each case, and every deadline for your dates.",
    href: "/perm-recruitment",
    question: "How long before filing do employers start recruiting?",
  },
  PERM: {
    id: "data-wait",
    lead: "Where DOL's queue stands, how fast it moves, what gets denied or audited, and the record by state, city, industry and citizenship.",
    href: "/perm-queue",
    question: STOP.perm!.question,
  },
  "I-140": {
    id: "data-i140",
    lead: "How long USCIS takes, how many petitions are approved and waiting on a visa number, and how often USCIS asks for more evidence.",
    href: "/uscis-processing-times",
    question: STOP.i140!.question,
  },
  "Visa availability": {
    id: "data-line",
    lead: "The visa bulletin since 2005, who's ahead of a priority date, and whether EB-2 or EB-3 gets there first.",
    href: "/visa-bulletin",
    question: STOP.bulletin!.question,
  },
  "I-485": {
    id: "data-i485",
    lead: "What each USCIS office holds and decides, how long the I-485, the work permit and the travel document take, and your own account's updates in plain words.",
    href: "/i485-by-field-office",
    question: STOP.i485!.question,
  },
  "Consular processing": {
    id: "data-consular",
    lead: "Consular processing: the National Visa Center's waiting list, the visas each embassy issues, where each post stands, and the wait for an interview.",
    href: "/consular-posts",
    question: STOP.consular!.question,
  },
  "After the green card": {
    id: "data-citizenship",
    lead: "The 90 days to file to remove a two-year card's conditions, and the first day to apply for citizenship, each worked out from the card.",
    href: "/tools/n400-early-filing",
    question: "When's the first day I can apply for citizenship?",
  },
  "Employers and firms": {
    id: "data-employers",
    lead: "Every sponsor and law firm in DOL's files, with its record, its cases waiting now, and any layoff notice or debarment.",
    href: "/perm-employers",
    question: "Does this employer sponsor green cards?",
  },
  Breakdowns: {
    id: "data-places",
    lead: "The PERM record by worksite state, city, industry and the worker's citizenship.",
    href: "/perm-by-state",
    question: "Which states have the most PERM cases?",
  },
  Wages: {
    id: "data-wages",
    lead: "What certified jobs pay, and where an offer sits among them.",
    href: "/perm-wages",
    question: "What do certified PERM jobs pay?",
  },
  "Other visas": {
    id: "data-visas",
    lead: "H-1B LCAs and the lottery, the six-year limit, the seasonal H-2A, H-2B and CW-1 programs, and the O-1.",
    href: "/lca-cases",
    question: STOP.h1b!.question,
  },
  "Asylum, TPS and DACA": {
    id: "data-protection",
    lead: "Every immigration court's backlog and its judges, the asylum work permit clock, TPS countries and their dates, and DACA renewals.",
    href: "/immigration-courts",
    question: "How many cases are waiting in immigration court?",
  },
  "Students and OPT": {
    id: "data-students",
    lead: "The employers that hired F-1 students on OPT, from ICE's own lists, and how far a pending H-1B carries a student's OPT.",
    href: "/opt-employers",
    question: "Which employers have the most students on OPT?",
  },
};

/**
 * One group's preview: the page's address, its question, the answer read from its own figures (a sentence, a figure
 * with its history, or a few bars), and the day it was true. An object on the band (the house's 2px edge and hard
 * offset), in the theme's own colours; on an ink band in dark mode it takes the page's ground so it never sits as a
 * dark card on a panel of the same dark.
 */
function Preview({ group, reading, ink }: { group: DataGroup; reading: TourReading | undefined; ink: boolean }) {
  const band = BANDS[group];
  const href = reading?.href ?? band.href;
  const moved = reading?.trend ? readTrend(reading.trend) : null;
  return (
    // An ink band puts its preview first, where StageBand pulls the column out to the page's edge: the margin brings
    // the card back to the band's own edge.
    <figure className={cn("object m-0 max-w-2xl p-5 text-foreground sm:p-7", ink && "dark:bg-background lg:ml-8")}>
      <p className="text-sm text-muted-foreground">{`permtracker.app${href}`}</p>{" "}
      <h3 className="mt-2 font-heading text-lg font-bold leading-snug">{keepWhole(band.question)}</h3>{" "}
      {reading?.answer ? (
        <p className="mt-4 font-heading text-2xl font-bold leading-tight sm:text-[1.75rem]">{keepWhole(reading.answer)}</p>
      ) : null}{" "}
      {reading?.figure ? (
        <div className="mt-4 border-t-2 border-border pt-4">
          <p className="font-mono text-3xl font-bold leading-none tabular-nums sm:text-4xl">{reading.figure.value}</p>{" "}
          <p className="mt-2 text-base leading-snug text-soft">{keepWhole(reading.figure.label)}</p>{" "}
          {reading.trend && moved ? (
            <div className="mt-3 grid grid-cols-[6rem_minmax(0,1fr)] items-center gap-3">
              <Sparkline points={reading.trend.points} label={reading.figure.label} tips={reading.trend.tips} tone={moved.tone} />{" "}
              <TrendChip trend={moved} className="justify-self-start" />
            </div>
          ) : null}
        </div>
      ) : null}{" "}
      {reading?.bars?.rows.length ? (
        <BarRows rows={reading.bars.rows} label={reading.bars.label} className="mt-5 border-t-2 border-border pt-4" />
      ) : null}{" "}
      {reading ? <figcaption className="mt-5 text-sm text-muted-foreground">{keepWhole(reading.when)}</figcaption> : null}
    </figure>
  );
}

function PageLinks({ group, ink }: { group: DataGroup; ink: boolean }) {
  const rule = ink ? "border-white/30 dark:border-border" : "border-border";
  const pages = SECTIONS.filter((s) => s.group === group);
  return (
    // One column beside the preview from 1024px, where the words' column is a third of the band and two columns split
    // a long name mid-word.
    <ul className={cn("mt-6 grid grid-cols-1 border-t-2 sm:grid-cols-2 sm:gap-x-6 lg:grid-cols-1", rule)}>
      {pages.map((p) => (
        <Fragment key={p.href}>
          {" "}
          <li className={cn("border-b-2", rule)}>
            <IntentLink href={p.href} className="group flex min-h-11 items-center gap-2 py-2 text-base font-bold leading-snug">
              <span className="min-w-0 group-hover:underline">{keepWhole(p.name)}</span>{" "}
              <ArrowRightIcon
                aria-hidden="true"
                weight="bold"
                className={cn("ml-auto size-4 shrink-0", ink ? "text-primary-on-ink dark:text-primary-text" : "text-primary-text")}
              />
            </IntentLink>
          </li>
        </Fragment>
      ))}
    </ul>
  );
}

function pageCount(group: DataGroup): string {
  const n = SECTIONS.filter((s) => s.group === group).length;
  return n === 1 ? "Its one page" : `Its ${n} pages`;
}

const TOUR_ID = "every-page";

export function DataTour({ readings = {} }: { readings?: Partial<Record<DataGroup, TourReading>> }) {
  return (
    <>
      <div id={TOUR_ID}>
        {GROUPS.map((g, i) => {
          const ink = i % 2 === 1;
          return (
            <StageBand
              measure="max-w-7xl px-4 sm:px-6"
              key={g}
              id={BANDS[g].id}
              index={i}
              flip={ink}
              ink={ink}
              bleed={false}
              title={g}
              lead={BANDS[g].lead}
              picture={<Preview group={g} reading={readings[g]} ink={ink} />}
            >
              {/* Fourteen groups of links ran a phone past fifteen screens: each waits behind one line there. */}
              <PhoneFold phoneOnly className="mt-4" title={<span className="font-bold">{pageCount(g)}</span>}>
                <PageLinks group={g} ink={ink} />
              </PhoneFold>
            </StageBand>
          );
        })}
      </div>{" "}
      <ListPages listId={TOUR_ID} total={GROUPS.length} perPage={2} phonePerPage={2} paramKey="steps" noun="steps" />
    </>
  );
}
