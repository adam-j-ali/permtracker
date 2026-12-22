import { Fragment } from "react";
import Link from "next/link";
import { ArrowRightIcon } from "@phosphor-icons/react/ssr";

import { AppWindow } from "@/components/marketing/AppWindow";
import { StageBand } from "@/components/scroll/StageBand";
import { PhoneFold } from "@/components/ui/phone-fold";
import type { WindowShots } from "@/components/marketing/AppWindow";
import { CALCULATOR_SHOTS } from "@/components/tools/calculatorShots";
import { DATA_SHOTS } from "@/components/tools/dataShots";
import { GROUPS, SECTIONS, type DataGroup, type DataNavSection } from "@/lib/siteMap";
import { cn } from "@/lib/utils";
import { keepWhole } from "@/components/ui/keep-whole";

/**
 * The calculators page as bands in the order a case moves, one after another as the reader scrolls (the attorney
 * page's pinned sideways stage stays that page's alone: owner, Oct 21 2026). Each band is one step of the Data
 * menu, its calculators read from the site map (the same list the menu, the rail and /today draw, so none can
 * drift), beside one of them answered, captured from the site itself with sample inputs.
 */

interface BandLook {
  lead: string;
  picture: { shots: WindowShots; alt: string };
  url: string;
  caption: string;
}

/**
 * How each step's band looks. A step with calculators and no look here fails the page's build (it renders statically),
 * and `calculator-tour.test.ts` fails first.
 */
export const LOOK: Partial<Record<DataGroup, BandLook>> = {
  "Your case": {
    lead: "Where your case is and its dates in, every step to the green card out, with the fees, and which category fits.",
    picture: CALCULATOR_SHOTS.plan,
    url: "permtracker.app/tools/green-card-timeline",
    caption: "Captured December 22, 2026, for a sample PERM filed January 15, 2026.",
  },
  "Wage request": {
    lead: "Before recruitment, DOL sets the wage the job must pay. These count the queue for it and read the levels.",
    picture: CALCULATOR_SHOTS.pwd,
    url: "permtracker.app/tools/pwd-calculator",
    caption: "Captured December 22, 2026, for the newest month DOL has received.",
  },
  Recruitment: {
    lead: "Enter the determination date and the recruitment dates. Every deadline under 20 CFR 656 is worked out and drawn to scale.",
    picture: CALCULATOR_SHOTS.deadlines,
    url: "permtracker.app/tools/perm-deadline-calculator",
    caption: "Captured December 22, 2026. Sample dates: a determination on August 3, 2026 and recruitment from August 23 to September 20.",
  },
  PERM: {
    lead: "Once the ETA 9089 is filed, DOL works its queue in order. These say when it's likely to reach yours.",
    picture: CALCULATOR_SHOTS.decision,
    url: "permtracker.app/tools/perm-timeline-calculator",
    caption: "Captured December 22, 2026, for a sample case DOL received on January 15, 2026.",
  },
  "I-140": {
    lead: "After certification the employer has 180 days to file with USCIS. These cover its queue and what keeps the priority date.",
    picture: CALCULATOR_SHOTS.i140,
    url: "permtracker.app/tools/i140-calculator",
    caption: "Captured December 22, 2026, from USCIS's own quarterly counts.",
  },
  "Visa availability": {
    lead: "The visa bulletin decides when a priority date can move to a green card. These show who's ahead of yours and how the cutoff has moved.",
    picture: CALCULATOR_SHOTS.line,
    url: "permtracker.app/tools/i485-queue-position",
    caption: "Captured December 22, 2026, for a sample EB-2 India priority date of June 15, 2019.",
  },
  "I-485": {
    lead: "Once the bulletin reaches a priority date, the I-485 waits at USCIS. This shows how many applications are pending ahead of yours.",
    picture: CALCULATOR_SHOTS.i485,
    url: "permtracker.app/tools/i485-queue-position",
    caption: "Captured December 22, 2026, for a sample India EB-2 priority date of January 2013.",
  },
  Consulate: {
    lead: "Abroad, NVC schedules the interview once the documents are accepted. Each consulate's page says when it should reach yours, from that consulate's own pace.",
    picture: DATA_SHOTS.consular,
    url: "permtracker.app/consular-posts",
    caption: "Captured December 22, 2026: the consulates page, where each consulate's estimate starts.",
  },
  "After the green card": {
    lead: "A two-year card's conditions come off in a 90-day window, and citizenship can be asked for 90 days early. Each date comes from the card, with its rule.",
    picture: CALCULATOR_SHOTS.citizenship,
    url: "permtracker.app/tools/n400-early-filing",
    caption: "Captured December 22, 2026, for a green card holder resident since March 15, 2022.",
  },
  Wages: {
    lead: "What certified jobs pay, and where an offer sits among them.",
    picture: DATA_SHOTS.wages,
    url: "permtracker.app/perm-wages",
    caption: "Captured December 22, 2026.",
  },
  "Students and OPT": {
    lead: "An F-1 student's status between OPT and the H-1B, the unemployment days OPT allows, each from its regulation, and an offer's chance in the H-1B draw.",
    picture: CALCULATOR_SHOTS.capgap,
    url: "permtracker.app/tools/cap-gap-calculator",
    caption: "Captured December 22, 2026. Sample dates: OPT ending June 10, 2026, an H-1B start of October 1, filed April 1.",
  },
  "Other visas": {
    lead: "A green card case runs alongside the H-1B clock. This counts its six years and the days a pending case adds.",
    picture: CALCULATOR_SHOTS.h1b,
    url: "permtracker.app/tools/h1b-six-year-limit",
    caption: "Captured December 22, 2026. Sample dates: status from October 1, 2021, and a PERM filed March 2, 2026.",
  },
  "Asylum, TPS and DACA": {
    lead: "An asylum applicant's days to a work permit: the day the I-765 can go in and the day USCIS can issue the card.",
    picture: CALCULATOR_SHOTS.asylum,
    url: "permtracker.app/tools/asylum-clock",
    caption: "Captured December 22, 2026. Sample date: an asylum application filed September 15, 2026.",
  },
};

/** Every step that has calculators, in the menu's order, with its calculators. */
export const TOOL_BANDS = GROUPS.map((group) => ({ group, tools: SECTIONS.filter((x) => x.group === group && x.tool) })).filter(
  (b) => b.tools.length > 0,
);

function ToolLinks({ tools, ink }: { tools: readonly DataNavSection[]; ink: boolean }) {
  const rule = ink ? "border-white/30 dark:border-border" : "border-border";
  return (
    <ul className={cn("mt-6 border-t-2", rule)}>
      {tools.map((t) => (
        <Fragment key={t.href}>
          {" "}
          <li className={cn("border-b-2", rule)}>
            <Link href={t.href} className="group flex min-h-11 items-center gap-3 py-2.5">
              <span className="min-w-0">
                <span className="block text-base font-bold leading-snug group-hover:underline">{keepWhole(t.name)}</span>{" "}
                <span className={cn("block text-sm leading-snug", ink ? "text-white/75 dark:text-muted-foreground" : "text-muted-foreground")}>
                  {keepWhole(t.does)}
                </span>
              </span>{" "}
              <ArrowRightIcon
                aria-hidden="true"
                weight="bold"
                className={cn("ml-auto size-4 shrink-0", ink ? "text-primary-on-ink dark:text-primary-text" : "text-primary-text")}
              />
            </Link>
          </li>
        </Fragment>
      ))}
    </ul>
  );
}

export function CalculatorTour() {
  return (
    <div>
      {TOOL_BANDS.map((b, i) => {
        const look = LOOK[b.group];
        if (!look) throw new Error(`CalculatorTour: the "${b.group}" step has calculators and no band look`);
        const ink = i % 2 === 1;
        return (
          <StageBand
            measure="max-w-7xl px-4 sm:px-6"
            key={b.group}
            id={b.group.toLowerCase().replace(/[^a-z0-9]+/g, "-")}
            index={i}
            flip={i % 2 === 1}
            ink={ink}
            title={b.group}
            lead={look.lead}
            picture={
              // A phone shows the first band's picture and folds the rest under their step's calculators.
              i === 0 ? (
                <AppWindow url={look.url} shots={look.picture.shots} alt={look.picture.alt} caption={look.caption} onBand={ink} />
              ) : (
                <PhoneFold phoneOnly title={<span className="text-base font-bold">See one answered</span>}>
                  <AppWindow url={look.url} shots={look.picture.shots} alt={look.picture.alt} caption={look.caption} onBand={ink} />
                </PhoneFold>
              )
            }
          >
            <ToolLinks tools={b.tools} ink={ink} />
          </StageBand>
        );
      })}
    </div>
  );
}
