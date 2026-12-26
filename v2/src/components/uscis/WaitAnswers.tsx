import { ArrowSquareOutIcon, HourglassMediumIcon } from "@phosphor-icons/react/ssr";

import { PageSection } from "@/components/data/PageSection";
import { keepWhole } from "@/components/ui/keep-whole";
import { longDate } from "@convex/lib/months";
import { WAIT_SOURCES, waitAnswers, waitSection } from "@/lib/uscisWaits";

/**
 * The "does X wait for Y" answers for a form's page (src/lib/uscisWaits.ts): each question, the answer with USCIS's own
 * words in it, and the USCIS page it rests on, with the day USCIS updated it and the day we read it.
 */
export function WaitAnswers({ form }: { form: string }) {
  const answers = waitAnswers(form);
  if (answers.length === 0) return null;
  const section = waitSection(form);
  return (
    <PageSection id="waits" title={section.title} lede={section.lede} foldOnPhone foldOnWide foldLine={`${answers.length === 1 ? "One question" : `${answers.length} questions`}, answered from USCIS's own pages.`}>
      <ul className="grid max-w-3xl grid-cols-1 gap-4">
        {answers.map((a) => {
          const source = WAIT_SOURCES[a.source];
          return (
            <li key={a.id} id={a.id} className="scroll-mt-24 border-l-4 border-primary bg-tint px-4 py-4 sm:px-5">
              <h3 className="flex items-start gap-2 font-heading text-lg font-bold leading-snug">
                <HourglassMediumIcon className="mt-1 size-5 shrink-0 text-primary-text" weight="duotone" aria-hidden="true" />
                <span>{keepWhole(a.question)}</span>
              </h3>{" "}
              <p className="mt-2 text-base leading-relaxed">{keepWhole(a.answer)}</p>{" "}
              <p className="mt-2 text-sm leading-relaxed text-soft">
                From USCIS&apos;s page{" "}
                <a href={source.href} target="_blank" rel="noopener noreferrer" className="link inline-flex min-h-[44px] items-center gap-1">
                  {keepWhole(source.name)}{" "}
                  <ArrowSquareOutIcon className="size-4 shrink-0" aria-hidden="true" />
                  <span className="sr-only">(opens in a new tab)</span>
                </a>
                , updated {longDate(source.updated)} and read {longDate(source.read)}.
              </p>
            </li>
          );
        })}
      </ul>
    </PageSection>
  );
}
