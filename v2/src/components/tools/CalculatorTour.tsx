import { Fragment } from "react";
import Link from "next/link";
import { ArrowRightIcon, CaretDownIcon } from "@phosphor-icons/react/ssr";

import { CalculatorSketch, type Sketch } from "@/components/tools/CalculatorSketch";
import { GROUPS, SECTIONS, type DataGroup, type DataNavSection } from "@/lib/siteMap";
import { keepWhole } from "@/components/ui/keep-whole";

/**
 * The calculators page's list, and the only one on it: one fold for each question a person has, its calculators read
 * from the site map (the same list the menu, the rail and /today draw, so none can drift), beside a small example
 * of an answer. The first is open; every link is in the served HTML.
 */

interface BandLook {
  /** The fold's heading: what a person with these calculators' question would ask. */
  question: string;
  lead: string;
  sketch: Sketch;
}

/**
 * How each step's band looks. A step with calculators and no look here fails the page's build (it renders statically),
 * and `calculator-tour.test.ts` fails first.
 */
export const LOOK: Partial<Record<DataGroup, BandLook>> = {
  "Your case": {
    question: "Which green card fits me, and what will it cost?",
    lead: "Where your case is and its dates in, every step to the green card out, with the fees, and which category fits.",
    sketch: { dates: ["Where your case is", "Every step still to come, with its fee", "Your green card"], you: 0 },
  },
  "Wage request": {
    question: "How long is the wage request, and what wage comes back?",
    lead: "Before recruitment, DOL sets the wage the job must pay. These count the queue for it and read the levels.",
    sketch: { bars: [["Level I", 40], ["Level II", 60], ["Level III", 80], ["Level IV", 100]] },
  },
  Recruitment: {
    question: "What are my recruitment and filing deadlines?",
    lead: "Enter the determination date and the recruitment dates. Every deadline under 20 CFR 656 is worked out and drawn to scale.",
    sketch: { dates: ["Wage determination", "Ads run", "Quiet period", "File the ETA 9089"] },
  },
  PERM: {
    question: "When will DOL decide, and when is a reply due?",
    lead: "Once the ETA 9089 is filed, DOL works its queue in order. These say when it's likely to reach yours.",
    sketch: { dates: ["Filed", "Today", "Likely decision"], you: 1 },
  },
  "I-140": {
    question: "What happens at the I-140, and can I change jobs?",
    lead: "After certification the employer has 180 days to file with USCIS. These cover its queue and what keeps the priority date.",
    sketch: { dates: ["PERM certified", "I-140 filed", "I-140 decided"] },
  },
  "Visa availability": {
    question: "When will my priority date be current?",
    lead: "The visa bulletin decides when a priority date can move to a green card. These show who's ahead of yours and how the cutoff has moved.",
    sketch: { dates: ["The bulletin's cutoff", "Your priority date"], you: 1 },
  },
  "I-485": {
    question: "Can I keep working while my I-485 waits?",
    lead: "Once the bulletin reaches a priority date, the I-485 waits at USCIS. This shows how many applications are pending ahead of yours.",
    sketch: { bars: [["Pending ahead of yours", 75], ["Yours and later", 35]], you: 1 },
  },
  Consulate: {
    question: "When is my consulate interview?",
    lead: "Abroad, NVC schedules the interview once the documents are accepted. Each consulate's page says when it should reach yours, from that consulate's own pace.",
    sketch: { dates: ["Documents accepted", "Interview scheduled", "Visa issued"] },
  },
  "After the green card": {
    question: "When can I renew, or apply for citizenship?",
    lead: "A two-year card's conditions come off in a 90-day window, and citizenship can be asked for 90 days early. Each date comes from the card, with its rule.",
    sketch: { dates: ["Card granted", "Window opens", "Card expires"] },
  },
  Wages: {
    question: "Is my job offer's pay ordinary?",
    lead: "What certified jobs pay, and where an offer sits among them.",
    sketch: { bars: [["Low end", 45], ["Middle", 70], ["Your offer", 80], ["High end", 100]], you: 2 },
  },
  "Students and OPT": {
    question: "How long does OPT carry me, and will I win the H-1B draw?",
    lead: "An F-1 student's status between OPT and the H-1B, the unemployment days OPT allows, each from its regulation, and an offer's chance in the H-1B draw.",
    sketch: { dates: ["OPT starts", "H-1B draw", "OPT ends"] },
  },
  "Other visas": {
    question: "How much H-1B time do I have left?",
    lead: "A green card case runs alongside the H-1B clock. This counts its six years and the days a pending case adds.",
    sketch: { bars: [["H-1B time used", 65], ["Time left", 35]], you: 1 },
  },
  "Asylum, TPS and DACA": {
    question: "When can I work while my asylum case waits?",
    lead: "An asylum applicant's days to a work permit: the day the I-765 can go in and the day USCIS can issue the card.",
    sketch: { dates: ["Asylum filed", "I-765 can go in", "Card can be issued"] },
  },
};

/** The fold the page opens with: the whole road, for someone who doesn't have one question yet. */
const OPEN_GROUP = "Your case" satisfies DataGroup;

/** Every step that has calculators, in the menu's order, with its calculators. */
export const TOOL_BANDS = GROUPS.map((group) => ({ group, tools: SECTIONS.filter((x) => x.group === group && x.tool) })).filter(
  (b) => b.tools.length > 0,
);

function ToolLinks({ tools }: { tools: readonly DataNavSection[] }) {
  return (
    <ul className="mt-4 border-t-2 border-border">
      {tools.map((t) => (
        <Fragment key={t.href}>
          {" "}
          <li className="border-b-2 border-border">
            <Link href={t.href} className="group flex min-h-11 items-center gap-3 py-2.5">
              <span className="min-w-0">
                <span className="block text-base font-bold leading-snug group-hover:underline">{keepWhole(t.name)}</span>{" "}
                <span className="block text-sm leading-snug text-muted-foreground">{keepWhole(t.does)}</span>
              </span>{" "}
              <ArrowRightIcon aria-hidden="true" weight="bold" className="ml-auto size-4 shrink-0 text-primary-text" />
            </Link>
          </li>
        </Fragment>
      ))}
    </ul>
  );
}

export function CalculatorTour() {
  return (
    <div className="border-t-2 border-border">
      {TOOL_BANDS.map((b) => {
        const look = LOOK[b.group];
        if (!look) throw new Error(`CalculatorTour: the "${b.group}" step has calculators and no band look`);
        return (
          <details key={b.group} id={b.group.toLowerCase().replace(/[^a-z0-9]+/g, "-")} className="group/step border-b-2 border-border" open={b.group === OPEN_GROUP}>
            <summary className="flex min-h-11 cursor-pointer list-none items-center gap-3 py-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring [&::-webkit-details-marker]:hidden">
              <h3 className="min-w-0 font-heading text-xl font-bold leading-tight">{keepWhole(look.question)}</h3>{" "}
              <span className="ml-auto text-sm text-muted-foreground sm:ml-0">
                {b.tools.length} <span className="sr-only sm:not-sr-only">{b.tools.length === 1 ? "calculator" : "calculators"}</span>
              </span>{" "}
              <CaretDownIcon
                weight="bold"
                aria-hidden="true"
                className="size-5 shrink-0 text-muted-foreground sm:ml-auto group-open/step:rotate-180 transition-transform duration-200 motion-reduce:transition-none"
              />
            </summary>{" "}
            <div className="grid grid-cols-1 gap-6 pb-6 lg:grid-cols-[minmax(0,1fr)_14rem] [&>*]:min-w-0">
              <div>
                <p className="text-base leading-relaxed text-muted-foreground">{keepWhole(look.lead)}</p>{" "}
                <ToolLinks tools={b.tools} />
              </div>{" "}
              {/* Beside the list where there's room; under it on a phone it only pushed the next question a screen down. */}
              <div className="hidden lg:block">
                <CalculatorSketch sketch={look.sketch} />
              </div>
            </div>
          </details>
        );
      })}
    </div>
  );
}
