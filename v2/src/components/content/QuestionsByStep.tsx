/**
 * Every question the site answers, grouped by the step it belongs to, each linked to the place that answers it. The
 * list is the search boxes' own (src/lib/search/questions.ts), so a question added there shows here. Each step folds
 * under its name and count (the first stands open on a computer); every link is in the served page.
 */
import { Fragment } from "react";
import { IntentLink } from "@/components/ui/intent-link";

import { keepWhole } from "@/components/ui/keep-whole";
import { PhoneFold } from "@/components/ui/phone-fold";
import { questionsByStep } from "@/lib/search/questions";
import { SECTION_TITLE } from "@/lib/pageTitle";

export function QuestionsByStep({ id = "by-step" }: { id?: string }) {
  return (
    <section id={id} aria-labelledby={`${id}-title`} className="scroll-mt-24">
      <h2 id={`${id}-title`} className={SECTION_TITLE}>
        Find your question by step
      </h2>{" "}
      <div className="mt-5">
        {questionsByStep().map(({ name, questions }, i) => (
          <Fragment key={name}>
            {" "}
            <div className="border-b border-border">
              {/* The first step stands open on a computer; a phone folds every one. */}
              <PhoneFold
                shutOn={i === 0 ? "phone" : "both"}
                title={<h3 className="py-2 font-heading text-lg font-bold">{keepWhole(`${name}: ${questions.length} ${questions.length === 1 ? "question" : "questions"}`)}</h3>}
              >
                <ul className="gap-10 pb-4 text-base sm:columns-2 lg:columns-3">
                  {questions.map((q) => (
                    <Fragment key={q.id}>
                      {" "}
                      <li className="break-inside-avoid">
                        <IntentLink href={q.page} className="link inline-flex min-h-11 items-center py-1.5 leading-snug">
                          <span>{keepWhole(q.question)}</span>
                        </IntentLink>
                      </li>
                    </Fragment>
                  ))}
                </ul>
              </PhoneFold>
            </div>
          </Fragment>
        ))}
      </div>
    </section>
  );
}
