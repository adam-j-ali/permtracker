import { Fragment } from "react";
import { IntentLink } from "@/components/ui/intent-link";
import { ArrowRightIcon } from "@phosphor-icons/react/ssr";

import { BoldPicture } from "@/components/ui/bold-picture";
import { keepWhole } from "@/components/ui/keep-whole";
import { PhoneFold } from "@/components/ui/phone-fold";
import type { BoldPictureName } from "@/lib/boldPictures";
import { GROUPS, SECTIONS, type DataGroup } from "@/lib/siteMap";

/**
 * The calculators page's list, and the only one on it: a card for each question a person has, with its picture and its
 * calculators read from the site map (the same list the menu, the rail and /today draw, so none can drift). A phone
 * shows the questions and opens the one that's pressed; a wide screen shows every calculator. The same shape as the
 * USCIS forms page (FormIndex).
 */

interface Look {
  /** The card's heading: what a person with these calculators' question would ask. */
  question: string;
  picture: BoldPictureName;
}

/**
 * How each step's card looks. A step with calculators and no look here fails the page's build (it renders statically),
 * and `calculator-tour.test.ts` fails first.
 */
export const LOOK: Partial<Record<DataGroup, Look>> = {
  "Your case": { question: "Which green card fits me, and what will it cost?", picture: "compass" },
  "Wage request": { question: "How long is the wage request, and what wage comes back?", picture: "coins" },
  Recruitment: { question: "What are my recruitment and filing deadlines?", picture: "news" },
  PERM: { question: "When will DOL decide, and when is a reply due?", picture: "queue" },
  "I-140": { question: "What happens at the I-140, and can I change jobs?", picture: "employer" },
  "Visa availability": { question: "When will my priority date be current?", picture: "date" },
  "I-485": { question: "Which form do I need, and can I work while it waits?", picture: "card" },
  "Consular processing": { question: "When is my visa interview, and does a bar apply?", picture: "globe" },
  "After the green card": { question: "When can I renew, or apply for citizenship?", picture: "certificate" },
  Wages: { question: "Is my job offer's pay ordinary?", picture: "bars" },
  "Students and OPT": { question: "How long does OPT carry me, and will I win the H-1B draw?", picture: "cap" },
  "Other visas": { question: "How much H-1B time do I have left?", picture: "wait" },
  "Asylum, TPS and DACA": { question: "When can I work while my asylum case waits?", picture: "shield" },
};

/** Every step that has calculators, in the menu's order, with its calculators. */
export const TOOL_BANDS = GROUPS.map((group) => ({ group, tools: SECTIONS.filter((x) => x.group === group && x.tool) })).filter(
  (b) => b.tools.length > 0,
);

/** A page under a question: its name and what it does. */
export interface QuestionPage {
  href: string;
  name: string;
  does?: string;
}

function QuestionCard({ id, question, picture, pages, count }: Look & { id: string; pages: readonly QuestionPage[]; count: string }) {
  return (
    <li id={id} className="scroll-mt-24 break-inside-avoid overflow-clip sm:mb-4 sm:border-2 sm:border-[var(--object-border)] sm:bg-card sm:shadow-[var(--object-shadow)]">
      <PhoneFold
        className="[&>summary]:pr-4"
        anchored
        title={
          <span className="flex min-w-0 flex-1 items-center gap-4 p-3 sm:p-4">
            <BoldPicture name={picture} framed className="w-16 shrink-0 sm:w-24" />{" "}
            <span className="min-w-0">
              <span role="heading" aria-level={3} className="block font-heading text-lg font-bold leading-snug sm:text-xl">
                {keepWhole(question)}
              </span>{" "}
              <span className="mt-0.5 block text-sm font-normal leading-snug text-soft sm:hidden">{count}</span>
            </span>
          </span>
        }
      >
        <ul className="divide-y divide-border border-t-2 border-border">
          {pages.map((t) => (
            <Fragment key={t.href}>
              <li>
                <IntentLink
                  href={t.href}
                  className="group flex min-h-14 items-center justify-between gap-3 px-4 py-2.5 hover:bg-tint focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
                >
                  <span className="min-w-0">
                    <span className="block text-base font-semibold leading-snug">{keepWhole(t.name)}</span>{" "}
                    {t.does ? <span className="block text-sm leading-snug text-soft">{keepWhole(t.does)}</span> : null}
                  </span>{" "}
                  <ArrowRightIcon aria-hidden="true" weight="bold" className="size-4 shrink-0 text-primary-text" />
                </IntentLink>
              </li>{" "}
            </Fragment>
          ))}
        </ul>
      </PhoneFold>
    </li>
  );
}

/** Every question with its calculators, then the pages about the reader's field, which take nothing about their case. */
export function CalculatorTour({ field }: { field: readonly QuestionPage[] }) {
  return (
    <ul className="gap-4 max-sm:divide-y-2 max-sm:divide-border max-sm:border-2 max-sm:border-[var(--object-border)] max-sm:bg-card max-sm:shadow-[var(--object-shadow)] lg:columns-2">
      {TOOL_BANDS.map((b) => {
        const look = LOOK[b.group];
        if (!look) throw new Error(`CalculatorTour: the "${b.group}" step has calculators and no look`);
        return (
          <Fragment key={b.group}>
            <QuestionCard
              id={b.group.toLowerCase().replace(/[^a-z0-9]+/g, "-")}
              {...look}
              pages={b.tools}
              count={`${b.tools.length} ${b.tools.length === 1 ? "calculator" : "calculators"}`}
            />{" "}
          </Fragment>
        );
      })}
      <QuestionCard id="your-field" question="What's usual in my field?" picture="podium" pages={field} count={`${field.length} pages`} />
    </ul>
  );
}
