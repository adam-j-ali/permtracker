import { Fragment } from "react";

import { keepWhole } from "@/components/ui/keep-whole";
import type { EmployerAnswer, EmployerAnswerId } from "@/lib/employerAnswers";

/**
 * The questions people search about an employer, each answered in a few sentences, right under the page's figures:
 * after the case box and the overview, before the chapters (the owner's first-things-first order). Each answer links
 * to the part of the page that holds it in full. The text is the same the page's FAQPage node carries
 * (src/lib/employerAnswers.ts), so what an engine reads is what a person sees.
 *
 * Tiles on the tint with no edge (DESIGN_SYSTEM: notes and tiles take no box), two to a row from a tablet up.
 */
export function EmployerAnswers({
  name,
  answers,
  links,
  className,
}: {
  name: string;
  answers: readonly EmployerAnswer[];
  /** Where each answer's detail is on the page. */
  links: Partial<Record<EmployerAnswerId, { href: string; text: string }>>;
  className?: string;
}) {
  if (answers.length === 0) return null;
  return (
    <section aria-labelledby="employer-answers-h" className={className}>
      <div className="sr-only">
        <h2 id="employer-answers-h">{`Short answers about ${name}`}</h2>
      </div>{" "}
      <div className="grid grid-cols-1 gap-4 [&>*]:min-w-0 md:grid-cols-2">
        {answers.map((a) => {
          const link = links[a.id];
          return (
            <Fragment key={a.id}>
              {" "}
              <div className="bg-tint p-4 sm:p-5">
                <h3 className="font-heading text-lg font-bold leading-snug [overflow-wrap:anywhere]">{keepWhole(a.question)}</h3>{" "}
                <p className="mt-2 max-w-prose text-base leading-relaxed">{keepWhole(a.answer)}</p>{" "}
                {link ? (
                  <a href={link.href} className="link mt-1 inline-flex min-h-11 items-center">
                    {link.text}
                  </a>
                ) : null}
              </div>
            </Fragment>
          );
        })}
      </div>
    </section>
  );
}
