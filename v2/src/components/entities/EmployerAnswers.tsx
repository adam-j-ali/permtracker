import { Fragment } from "react";

import { keepWhole } from "@/components/ui/keep-whole";
import { PhoneFold } from "@/components/ui/phone-fold";

/** One answer: the question as people ask it and its plain-text answer (employerAnswers, firmAnswers). */
export interface EntityAnswer {
  id: string;
  question: string;
  answer: string;
}

/**
 * The questions people search about an employer or a law firm, each answered in a few sentences, right under the page's figures:
 * after the case box and the overview, before the chapters (the owner's first-things-first order). Each answer links
 * to the part of the page that holds it in full. The text is the same the page's FAQPage node carries
 * (src/lib/employerAnswers.ts), so what an engine reads is what a person sees.
 *
 * Tiles on the tint with no edge (DESIGN_SYSTEM: notes and tiles take no box), two to a row from a tablet up, and an
 * odd last one takes the whole row.
 */
export function EntityAnswers({
  name,
  answers,
  links = {},
  headingId = "employer-answers-h",
  className,
}: {
  name: string;
  answers: readonly EntityAnswer[];
  /** Where each answer's detail is on the page. */
  links?: Partial<Record<string, { href: string; text: string }>>;
  /** The section's heading id, one per page. */
  headingId?: string;
  className?: string;
}) {
  if (answers.length === 0) return null;
  return (
    <section aria-labelledby={headingId} className={className}>
      <div className="sr-only">
        <h2 id={headingId}>{`Short answers about ${name}`}</h2>
      </div>{" "}
      <div className="grid grid-cols-1 gap-4 [&>*]:min-w-0 md:grid-cols-2 md:[&>*:last-child:nth-child(odd)]:col-span-2">
        {answers.map((a) => {
          const link = links[a.id];
          return (
            <Fragment key={a.id}>
              {" "}
              <div className="bg-tint p-4 sm:p-5">
                {/* A phone lists the questions and opens one at a time; the answers stay in the served page. */}
                <PhoneFold plain title={<h3 className="font-heading text-lg font-bold leading-snug [overflow-wrap:anywhere]">{keepWhole(a.question)}</h3>}>
                  <p className="mt-2 max-w-prose text-base leading-relaxed">{keepWhole(a.answer)}</p>{" "}
                  {link ? (
                    <a href={link.href} className="link mt-1 inline-flex min-h-11 items-center">
                      {link.text}
                    </a>
                  ) : null}
                </PhoneFold>
              </div>
            </Fragment>
          );
        })}
      </div>
    </section>
  );
}

/** The employer pages' name for the same part. */
export const EmployerAnswers = EntityAnswers;
