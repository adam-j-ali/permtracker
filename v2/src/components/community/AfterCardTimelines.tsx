import type { FunctionReturnType } from "convex/server";

import type { api } from "@convex/_generated/api";
import { afterCardDates, type AfterCardId } from "@convex/lib/afterCardTimeline";
import { MarkKey, markLook, StepTrack, trackSpan } from "@/components/community/TimelineBoard";
import { ChartTips } from "@/components/data/ChartTips";
import { PageSection } from "@/components/data/PageSection";
import { KeepWhole, keepWhole } from "@/components/ui/keep-whole";
import { PagedTable } from "@/components/ui/paged-table";
import { formatInt } from "@/lib/format";
import { officeByCode } from "@/lib/uscisOffices";

/**
 * The I-751s or N-400s people shared on their own and chose to list, on that form's page: one row each, the days from its
 * filing to each step, and its office once enough of them name it (convex/communityTimelines.ts `afterCard`), drawn as the green card list draws a
 * case. The query sends rows only once enough people have listed theirs. Draws nothing before.
 */

export type AfterCardView = FunctionReturnType<typeof api.communityTimelines.afterCard>;
export const AFTER_CARD_LIST_ID = "shared-timelines";

/** Each step's mark, by the green card list's step that looks the same. */
const LOOKS_LIKE: Record<string, string> = {
  afterFiledOn: "i485FiledOn",
  afterBiometricsOn: "biometricsOn",
  afterInterviewOn: "interviewOn",
  afterApprovedOn: "i140ApprovedOn",
  afterDeniedOn: "i485DeniedOn",
  afterOathOn: "greenCardOn",
};
const look = (id: string) => markLook(LOOKS_LIKE[id] ?? id);

export function AfterCardTimelines({ form, name, view }: { form: AfterCardId; name: string; view: AfterCardView | null }) {
  if (!view?.open || view.rows.length === 0) return null;
  const { rows } = view;
  const dates = afterCardDates(form);
  const short = (id: string) => dates.find((d) => d.id === id)?.short ?? id;
  const span = trackSpan(rows.flatMap((r) => r.steps.map((s) => s.day)));
  const drawn = dates.filter((d) => d.id === "afterFiledOn" || rows.some((r) => r.steps.some((s) => s.id === d.id)));
  const cell = "px-3 py-3 max-sm:px-2 align-top";
  return (
    <PageSection id={AFTER_CARD_LIST_ID} title={`${name} timelines people shared`} foldOnPhone foldOnWide foldLine={`${formatInt(rows.length)} so far.`}>
      <MarkKey marks={drawn.map((d) => ({ id: d.id, look: look(d.id), words: d.short }))} />{" "}
      <div className="mt-4">
        <ChartTips label={`${name} timelines people shared, each step by days from the filing`}>
          <PagedTable
            label={`${name} timelines people shared`}
            noun="timelines"
            perPage={10}
            phonePerPage={5}
            columns={[
              { label: "Newest step", className: "px-3 py-2 max-sm:px-2 font-bold", keys: rows.map((r) => dates.findIndex((d) => d.id === r.steps.at(-1)?.id)), descending: true },
              {
                label: `Days from filing, 0 to ${formatInt(span)}`,
                sortLabel: "Days from filing",
                className: "w-3/4 px-3 py-2 max-sm:px-2 font-bold",
                keys: rows.map((r) => r.steps.at(-1)?.day ?? null),
              },
            ]}
            headClassName="bg-sage text-left"
            tableClassName="w-full border-collapse text-left text-base"
            boxClassName="border-t-2 border-[var(--object-border)]"
            rows={rows.map((r, i) => (
              <tr key={i} className="border-t-2 border-border/40">
                <th scope="row" className={`${cell} text-left font-semibold`}>
                  {`${short(r.steps.at(-1)?.id ?? "")} `}
                  {/* Only once enough listed timelines name it. */}
                  {r.office && officeByCode(r.office) ? (
                    <span className="block text-sm font-normal text-muted-foreground"><KeepWhole>{`${name} at ${officeByCode(r.office)!.name}`}</KeepWhole></span>
                  ) : null}
                </th>
                <td className={cell}>
                  <StepTrack
                    span={span}
                    marks={[{ id: "afterFiledOn", day: 0 }, ...r.steps].map((s) => ({
                      ...s,
                      look: look(s.id),
                      tip: `${short(s.id)}\n${s.id === "afterFiledOn" ? "The first step" : `Day ${formatInt(s.day)} from the filing`}`,
                    }))}
                  />{" "}
                  <span className="block text-sm">
                    {keepWhole(r.steps.map((s) => `${short(s.id)} ${s.day === 0 ? "the same day" : `day ${formatInt(s.day)}`}`).join(", "))}{" "}
                  </span>
                </td>
              </tr>
            ))}
          />
        </ChartTips>
      </div>{" "}
      <p className="mt-3 max-w-3xl text-base leading-relaxed text-soft">
        <KeepWhole>
          {`Days are counted from the day the ${name} was filed. People gave their own dates, and we check each timeline. A step shows up to a month after its day, so no row gives a date away.`}
        </KeepWhole>
      </p>
    </PageSection>
  );
}
