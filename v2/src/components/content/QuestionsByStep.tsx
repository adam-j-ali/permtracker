/**
 * Every question the site answers, grouped by the step it belongs to, each linked to the place that answers it. The
 * list is the search boxes' own (src/lib/search/questions.ts), so a question added there shows here. On a phone each
 * step folds; every link is in the served page.
 */
import { Fragment } from "react";
import Link from "next/link";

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
      <div className="mt-5 gap-10 sm:columns-2 lg:columns-3">
        {questionsByStep().map(({ name, questions }) => (
          <Fragment key={name}>
            {" "}
            <div className="break-inside-avoid border-b border-border sm:mb-8 sm:border-b-0">
              <PhoneFold title={<h3 className="font-heading text-lg font-bold">{keepWhole(name)}</h3>}>
                <ul className="pb-4 text-base sm:pb-0 sm:pt-1">
                  {questions.map((q) => (
                    <Fragment key={q.id}>
                      {" "}
                      <li>
                        <Link href={q.page} className="link inline-flex min-h-11 items-center py-1.5 leading-snug">
                          <span>{keepWhole(q.question)}</span>
                        </Link>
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
