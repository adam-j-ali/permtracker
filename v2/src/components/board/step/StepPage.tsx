import type { ReactNode } from "react";

import { ChapterFold } from "@/components/entities/ChapterFold";
import { ChapterNav, type ChapterItem } from "@/components/entities/Chapters";
import { PAGE_TITLE } from "@/lib/pageTitle";
import { PagePicture } from "@/components/ui/page-picture";
import type { BoldPictureName } from "@/lib/boldPictures";

/**
 * The one layout every step page uses (U1, Dec 2 2026): the wage request, PERM, the I-140,
 * the I-485 or the consulate, and the LCA and seasonal boards, each in its own words. A fix here lands on all of them.
 *
 * THE ORDER NEVER CHANGES, and a page can't reorder it, because each part is a slot this layout places:
 *
 *   1. Your case     the case box and the follow by email          #your-case
 *   2. Right now     where the agency is, today so far, the last full day, the wait   #right-now
 *   3. Pick          one row of controls and the picked period's figures            #pick (the slot's own)
 *   4. Pictures      the pick drawn, then the page's own pictures                   #pictures
 *   5. Explanations  folded at the bottom: How this works, Questions, Sources and dates   #how #questions #sources
 *
 * A page's older parts sit inside these slots under their own anchors, so every old address and #anchor still lands.
 * `end` closes the page on the reader's own next step.
 */

export interface StepPageProps {
  /** The page's one name, as its H1. */
  title: ReactNode;
  /** The page's own picture, beside the title, for a page whose answer doesn't already open on one. */
  picture?: BoldPictureName;
  /** The answer first: the sentence a search result or an AI answer quotes. */
  lead: ReactNode;
  /** What the lead's one sentence leaves out, said at the top of "Right now" (the header holds the answer alone). */
  more?: ReactNode;
  /** The answer as a picture under the lead (StepAnswer): the figure, its trend, whose it is. */
  answer?: ReactNode;
  /** Said above every figure it qualifies, when the page's figures are provisional. */
  notice?: ReactNode;
  /** Structured data and anything else the page carries unseen. */
  head?: ReactNode;
  /** The page's own parts inside "Right now", in the order it draws them: the chapter bar lists them before "Pick a period". */
  nowChapters?: ChapterItem[];
  /** The page's own parts, after the five the layout names: their anchors, for the chapter bar. */
  chapters?: readonly ChapterItem[];
  yourCase: ReactNode;
  /**
   * For a page whose case box and list of cases are one search (the wage request list): the search draws itself first
   * as the case box, `middle` (right now, the pick and the pictures) between, then its pages of cases. The layout keeps
   * its order and anchors; `yourCase` is left out.
   */
  around?: (middle: ReactNode) => ReactNode;
  now: ReactNode;
  pick: ReactNode;
  pictures: ReactNode;
  how: ReactNode;
  questions: ReactNode;
  sources: ReactNode;
  end?: ReactNode;
}

/** The layout's own anchors, in its order: a step page's chapter bar starts with these. */
export const STEP_SECTIONS = [
  { id: "your-case", label: "Your case" },
  { id: "right-now", label: "Right now" },
  { id: "pick", label: "Pick a period" },
] as const;

const h2 = "font-heading text-3xl font-bold leading-tight sm:text-4xl";

export function StepPage({ title, picture, lead, more, answer, notice, head, nowChapters = [], chapters = [], yourCase, around, now, pick, pictures, how, questions, sources, end }: StepPageProps) {
  const middle = (
    <>
      <section id="right-now" aria-labelledby="right-now-h" className="mt-10 scroll-mt-24" data-step-part="right-now">
        <h2 id="right-now-h" className="font-heading text-2xl font-bold sm:text-3xl">
          Right now
        </h2>{" "}
        {more ? <p className="mt-2 max-w-2xl text-base leading-relaxed text-muted-foreground">{more}</p> : null}
        <div className="mt-4">{now}</div>
      </section>{" "}

      <div data-step-part="pick">{pick}</div>{" "}

      <section id="pictures" aria-label="Pictures" className="scroll-mt-24" data-step-part="pictures">
        {pictures}
      </section>{" "}
    </>
  );
  return (
    <div className="mx-auto w-full max-w-7xl px-4 pb-12 sm:px-6 sm:pb-16" data-step-page="">
      <div className="pt-10 sm:pt-12" />
      {head}
      <header>
        {picture ? <PagePicture name={picture} /> : null}{" "}
        <h1 className={PAGE_TITLE}>{title}</h1>{" "}
        {/* The lead is the page's answer in a sentence (where DOL is, what it decided): the first-screen check counts it. */}
        <p className="mt-4 max-w-2xl text-lg leading-relaxed text-muted-foreground" data-answer="">{lead}</p>
        {/* The answer's cards share the page's column: two side by side at equal height on a wide screen (the answer and
            the skip-the-wait card), one in its left half, so no card ends at its own width beside empty space. */}
        {answer ? (
          <div className="mt-6 grid grid-cols-1 gap-4 [&>*]:mt-0 [&>*]:min-w-0 [&>*]:max-w-none lg:grid-cols-2" data-step-answer="">
            {answer}
          </div>
        ) : null}
      </header>{" "}
      {notice ? <div className="mt-6">{notice}</div> : null}{" "}
      {/* A chapter called "next" is the page's `end`, drawn under the explanations, so its chip comes after theirs. */}
      <ChapterNav items={[...STEP_SECTIONS.slice(0, 2), ...nowChapters, ...STEP_SECTIONS.slice(2), ...chapters.filter((c) => c.id !== "next"), { id: "how", label: "How this works" }, ...chapters.filter((c) => c.id === "next")]} className="mt-8" />{" "}

      {around ? (
        // The search names itself: its own heading is the case box's, and #your-case lands on it.
        <div className="mt-8">
          <div id="your-case" className="scroll-mt-24" data-step-part="your-case" />
          {around(middle)}
        </div>
      ) : (
        <>
          <section id="your-case" aria-labelledby="your-case-h" className="mt-8 scroll-mt-24" data-step-part="your-case">
            <h2 id="your-case-h" className="font-heading text-2xl font-bold sm:text-3xl">
              Your case
            </h2>{" "}
            <div className="mt-3">{yourCase}</div>
          </section>{" "}
          {middle}
        </>
      )}{" "}

      <section aria-label="Explanations" className="mt-16 border-t-2 border-border pt-8" data-step-part="explanations">
        <h2 className={h2}>More about these figures</h2>{" "}
        <div id="how" className="scroll-mt-24">
          <ChapterFold summary="How this works">{how}</ChapterFold>
        </div>{" "}
        <div id="questions" className="scroll-mt-24">
          <ChapterFold summary="Questions">{questions}</ChapterFold>
        </div>{" "}
        <div id="sources" className="scroll-mt-24">
          <ChapterFold summary="Sources and dates">{sources}</ChapterFold>
        </div>
      </section>{" "}
      {end}
    </div>
  );
}
