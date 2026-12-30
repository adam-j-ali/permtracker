import { Fragment } from "react";
import { IntentLink } from "@/components/ui/intent-link";

import { ChartTips } from "@/components/data/ChartTips";
import { ListPages } from "@/components/ui/list-pages";
import { entityHref } from "@/lib/entityPayload";
import type { BehindMonths as Behind } from "@/lib/employerStages";
import { formatInt, formatShareOf } from "@/lib/format";
import { monthYear } from "@convex/lib/months";
import { CARD_TITLE } from "@/lib/pageTitle";

/**
 * Employers whose cases move slower than others filed in the same months: cases DOL still has in analyst review from
 * filing months it has passed. Counts and what the same months left for everyone, and no reason: DOL gives none.
 */
export function BehindMonths({ behind }: { behind: Behind }) {
  if (behind.employers.length === 0) return null;
  return (
    <section className="mt-10" aria-labelledby="behind-the-line" data-answer>
      <h2 id="behind-the-line" className={CARD_TITLE}>
        Behind the line: employers slower than their filing month
      </h2>{" "}
      <p className="mt-2 max-w-3xl text-base leading-relaxed text-soft">
        {`DOL is deciding cases filed in ${monthYear(behind.front)}. Of the ${formatInt(behind.filed)} filed in the year before that, ${formatInt(behind.waiting)} are still in analyst review (${formatShareOf(behind.waiting, behind.filed)}). At these employers it's at least twice the share their filing months left waiting for everyone. DOL doesn't say why.`}
      </p>{" "}
      <ChartTips label="PERM cases still in line from months DOL has passed, by employer" className="mt-4">
        <ol id="behind-employers" className="divide-y divide-border border-y-2 border-border">
          {behind.employers.map((r) => {
            const usual = r.expected < 1 ? "fewer than 1" : `about ${formatInt(Math.round(r.expected))}`;
            return (
              <Fragment key={r.slug ?? r.name}>
                {" "}
                <li
                  className="grid grid-cols-[minmax(0,1fr)_4.5rem] items-center gap-x-4 py-3"
                  data-tip={`${r.name}\n${formatInt(r.waiting)} of ${formatInt(r.filed)} still in line; ${usual} at the usual pace`}
                >
                  <span className="min-w-0">
                    <span className="block font-bold [overflow-wrap:anywhere]">
                      {r.slug ? (
                        <IntentLink href={entityHref("employer", r.slug)} className="link max-sm:-my-3 max-sm:block max-sm:py-3">
                          {r.name}
                        </IntentLink>
                      ) : (
                        r.name
                      )}
                    </span>{" "}
                    <span className="block text-sm text-muted-foreground">
                      {`${formatInt(r.waiting)} of ${formatInt(r.filed)} still in line, ${usual} at the usual pace`}
                    </span>
                  </span>{" "}
                  <span className="text-right font-heading text-xl font-bold tabular-nums">
                    {formatInt(r.waiting)}
                  </span>
                </li>
              </Fragment>
            );
          })}
        </ol>
      </ChartTips>{" "}
      <ListPages listId="behind-employers" total={behind.employers.length} perPage={behind.employers.length} phonePerPage={5} paramKey="behind" noun="employers" />
    </section>
  );
}
