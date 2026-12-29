import { Fragment } from "react";

import { KeepWhole, keepWhole } from "@/components/ui/keep-whole";
import { NewTabLink } from "@/components/ui/new-tab-link";
import { PhonePart } from "@/components/ui/phone-part";
import { PhoneFold } from "@/components/ui/phone-fold";
import { formatInt } from "@/lib/format";
import { H2B_FIRST_HALF_CAP, H2B_YEAR_CAP, type H2bCapEvent, type H2bCapYear } from "@/lib/h2bCap";
import { longDate } from "@convex/lib/months";
import { SECTION_TITLE } from "@/lib/pageTitle";
import { cn } from "@/lib/utils";

/**
 * The H-2B cap (/seasonal-cases#h2b-cap): whether the newest fiscal year's visas are taken, then each year's parts with
 * the count and the day USCIS's notice gave (src/lib/h2bCap.ts). Server component.
 */

/** A part's figure and what it is. */
function partWords(e: H2bCapEvent): { figure: string; what: string } {
  switch (e.part) {
    case "added":
      return { figure: formatInt(e.visas ?? 0), what: "extra visas a rule added to the year, up to this many" };
    case "first-half":
      return { figure: formatInt(H2B_FIRST_HALF_CAP), what: `for jobs starting October 1, ${e.fiscalYear - 1} to March 31, ${e.fiscalYear}: all taken` };
    case "second-half":
      return { figure: "Second half", what: `for jobs starting April 1 to September 30, ${e.fiscalYear}: all taken` };
    case "supplement":
      return { figure: formatInt(e.visas ?? 0), what: `extra visas for returning workers${e.starts ? `, start dates ${e.starts}` : ""}: all taken` };
  }
}

/** An earlier year's answer, for its closed line. */
function halves(y: H2bCapYear): string {
  if (y.events.some((e) => e.part === "second-half")) return "Both halves taken.";
  return y.events.some((e) => e.part === "first-half") ? "First half taken." : "Neither half announced as taken.";
}

/** Where the newest year stands, in a sentence or two. */
function standing(y: H2bCapYear): string {
  const said = (part: H2bCapEvent["part"]) => y.events.find((e) => e.part === part);
  const first = said("first-half");
  const second = said("second-half");
  const day = (e: H2bCapEvent) => longDate(e.day) ?? e.day;
  if (second) return `Both halves of the H-2B visas for fiscal year ${y.fiscalYear} are taken. USCIS said so for the second on ${day(second)}.`;
  if (first) return `The first half of the H-2B visas for fiscal year ${y.fiscalYear} is taken, USCIS said on ${day(first)}. It hasn't said that of the second half, for jobs starting April 1, ${y.fiscalYear} or later.`;
  return `USCIS hasn't said either half of the H-2B visas for fiscal year ${y.fiscalYear} is taken.`;
}

export function SeasonalCapSection({ years }: { years: readonly H2bCapYear[] }) {
  const newest = years[0];
  if (!newest) return null;
  return (
    <section id="h2b-cap" className="mt-14 scroll-mt-24 max-sm:mt-3" aria-labelledby="h2b-cap-title">
      <PhonePart title="Are there H-2B visas left?" line={`Fiscal year ${newest.fiscalYear}: ${halves(newest)}`}>
      <h2 id="h2b-cap-title" className={cn(SECTION_TITLE, "max-sm:sr-only")}>
        <KeepWhole>{"Are there H-2B visas left?"}</KeepWhole>
      </h2>{" "}
      <p className="mt-3 max-w-3xl text-lg leading-relaxed">{keepWhole(standing(newest))}</p>{" "}
      <p className="mt-2 max-w-3xl text-base leading-relaxed text-soft">
        {keepWhole(`The law allows ${formatInt(H2B_YEAR_CAP)} H-2B visas a fiscal year, at most ${formatInt(H2B_FIRST_HALF_CAP)} of them from October through March. A yearly rule can add more, mostly for returning workers.`)}
      </p>{" "}
      <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-3 [&>*]:min-w-0">
        {years.map((y, i) => {
          const title = <h3 className="font-heading text-lg font-bold">{`Fiscal year ${y.fiscalYear}`}</h3>;
          const parts = (
            <ul className="mt-2 divide-y divide-border">
              {y.events.map((e) => {
                const w = partWords(e);
                return (
                  <Fragment key={`${e.part}|${e.visas}`}>
                    {" "}
                    <li className="py-3">
                      <p className="font-mono text-2xl font-bold tabular-nums">{w.figure}</p>{" "}
                      <p className="text-base leading-relaxed">{keepWhole(w.what)}</p>{" "}
                      <NewTabLink href={e.url} className="min-h-11 text-sm">
                        {`Notice of ${longDate(e.day) ?? e.day}`}
                      </NewTabLink>
                    </li>
                  </Fragment>
                );
              })}
            </ul>
          );
          return (
            <Fragment key={y.fiscalYear}>
              {" "}
              <div className="object self-start p-4 sm:p-5">
                {/* The newest year answers the question; earlier years are a tap away on a phone. */}
                {i === 0 ? (
                  <>
                    {title} {parts}
                  </>
                ) : (
                  <PhoneFold
                    title={
                      <span className="min-w-0 flex-1">
                        {title}{" "}
                        <span className="block text-base font-normal sm:hidden">{halves(y)}</span>
                      </span>
                    }
                  >
                    {parts}
                  </PhoneFold>
                )}
              </div>
            </Fragment>
          );
        })}
      </div>
      </PhonePart>
    </section>
  );
}
