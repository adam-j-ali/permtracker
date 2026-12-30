import { Fragment } from "react";
import { IntentLink } from "@/components/ui/intent-link";
import { ArrowUpRightIcon } from "@phosphor-icons/react/ssr";

import { upperFirst } from "@/lib/format";
import { cn } from "@/lib/utils";
import { keepWhole } from "@/components/ui/keep-whole";
import { SECTION_TITLE } from "@/lib/pageTitle";

/**
 * The end of a calculator page: the other calculators, and the writing that
 * explains the thing it just calculated.
 *
 * Exists because the suite shipped as a closed loop. Every calculator linked to
 * other calculators and to signup, and nothing pointed back at the guides that
 * explain the rules behind the numbers, so a reader who wanted the reasoning
 * had to go and find it. Links running one way are half a link graph.
 */

export interface RelatedReading {
  href: string;
  label: string;
  /** Why this is worth reading from here, in one clause. */
  note: string;
}

export interface ToolPageFooterProps {
  /** The page rendering this. Kept for callers; its siblings are the section list. */
  currentHref?: string;
  reading: readonly RelatedReading[];
  /** The guide that explains the page, named on its own line under the cards. */
  guide?: { href: string; label: string };
}

/** A page ends with a few related reads on cards, never a wall of them; the rest are links in the line below. */
const MAX_CARDS = 3;
const LINE_LINK = "link inline-block py-2.5 text-base font-bold";
const COLUMNS: Record<number, string> = { 1: "", 2: "sm:grid-cols-2", 3: "md:grid-cols-3" };

export function ToolPageFooter({ reading, guide }: ToolPageFooterProps) {
  return (
    <>
      {reading.length > 0 ? (
        <section className="mt-12">
          <h2 className={SECTION_TITLE}>The rules behind these numbers</h2>
          {/* As many columns as links, so a third link never sits alone under two with an empty space beside it. */}
          <ul className={cn("mt-6 grid gap-x-8 gap-y-6", COLUMNS[Math.min(reading.length, MAX_CARDS)])}>
            {reading.slice(0, MAX_CARDS).map((r) => (
              <li key={r.href} className="flex">
                <IntentLink
                  href={r.href}
                  className="group flex w-full flex-col border-t-2 border-[var(--object-border)] p-3 focus:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 border-2 shadow-hard hover:border-primary hover:shadow-hard-lg active:shadow-hard-sm bg-card transition-[color,background-color,border-color,box-shadow,transform]"
                >
                  <span className="flex items-start justify-between gap-3">
                    <span className="font-heading text-base font-bold leading-tight group-hover:underline">
                      {keepWhole(r.label)}
                    </span>
                    <ArrowUpRightIcon
                      className="mt-0.5 h-4 w-4 shrink-0 text-primary-text motion-safe:group-hover:translate-x-0.5 motion-safe:group-hover:-translate-y-0.5 transition-[color,background-color,border-color,box-shadow,transform]"
                      aria-hidden="true"
                    />
                  </span>{" "}
                  <span className="mt-1.5 text-base leading-relaxed text-soft">
                    {keepWhole(upperFirst(r.note))}
                  </span>
                </IntentLink>
              </li>
            ))}
          </ul>{" "}
          {guide || reading.length > MAX_CARDS ? (
            <p className="mt-4 flex flex-wrap gap-x-8">
              {guide ? (
                <IntentLink href={guide.href} className={LINE_LINK}>
                  {guide.href.startsWith("/blog/") ? "The article: " : "The guide: "}
                  {keepWhole(guide.label)}
                </IntentLink>
              ) : null}{" "}
              {reading.slice(MAX_CARDS).map((r) => (
                <Fragment key={r.href}>
                  <IntentLink href={r.href} className={LINE_LINK}>
                    {keepWhole(r.label)}
                  </IntentLink>{" "}
                </Fragment>
              ))}
            </p>
          ) : null}
        </section>
      ) : null}
    </>
  );
}
