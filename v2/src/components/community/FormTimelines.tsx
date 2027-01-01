import type { FunctionReturnType } from "convex/server";

import type { api } from "@convex/_generated/api";
import { classLabel, formDates, ROUND_WORDS, type FormDateId, type FormTimelineId } from "@convex/lib/formTimeline";
import { MarkKey, markLook, StepTrack, trackSpan } from "@/components/community/TimelineBoard";
import { ChartTips } from "@/components/data/ChartTips";
import { PageSection } from "@/components/data/PageSection";
import { KeepWhole, keepWhole } from "@/components/ui/keep-whole";
import { PagedTable } from "@/components/ui/paged-table";
import { formatInt } from "@/lib/format";
import { officeByCode } from "@/lib/uscisOffices";

/**
 * The timelines of one form people shared on its own and chose to list, on that form's page: one row each, the days from its
 * filing to each step, and its office, visa class, or whether it's a first request, once enough of them say the same (convex/communityTimelines.ts
 * `afterCard`), drawn as the green card list draws a case. The query sends rows only once enough people have listed theirs. Draws nothing before.
 */

export type FormTimelinesView = FunctionReturnType<typeof api.communityTimelines.afterCard>;
export const FORM_LIST_ID = "shared-timelines";

/** Each step's mark, by the green card list's step that looks the same. */
const LOOKS_LIKE: Record<FormDateId, string> = {
  afterFiledOn: "i485FiledOn",
  afterBiometricsOn: "biometricsOn",
  // The open ring: no form that asks about evidence has an interview.
  afterRfeOn: "interviewOn",
  afterInterviewOn: "interviewOn",
  // No row shows a permit's own filing day (convex/lib/formTimeline.ts `toFormRow`).
  afterPermitFiledOn: "eadOn",
  afterPermitApprovedOn: "eadOn",
  afterApprovedOn: "i140ApprovedOn",
  afterDeniedOn: "i485DeniedOn",
  afterOathOn: "greenCardOn",
};
const look = (id: string) => markLook((LOOKS_LIKE as Readonly<Record<string, string>>)[id] ?? id);

export function FormTimelines({ form, name, view }: { form: FormTimelineId; name: string; view: FormTimelinesView | null }) {
  if (!view?.open || view.rows.length === 0) return null;
  const { rows } = view;
  const dates = formDates(form);
  const short = (id: string) => dates.find((d) => d.id === id)?.short ?? id;
  const span = trackSpan(rows.flatMap((r) => r.steps.map((s) => s.day)));
  const drawn = dates.filter((d) => d.id === "afterFiledOn" || rows.some((r) => r.steps.some((s) => s.id === d.id)));
  const cell = "px-3 py-3 max-sm:px-2 align-top";
  return (
    <PageSection id={FORM_LIST_ID} title={`${name} timelines people shared`} foldOnPhone foldOnWide foldLine={`${formatInt(rows.length)} so far.`}>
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
                  {/* Each only once enough listed timelines say the same. */}
                  {[r.office && officeByCode(r.office) ? `${name} at ${officeByCode(r.office)!.name}` : null, r.visaClass ? classLabel(r.visaClass) : null, r.round ? ROUND_WORDS[form]?.[r.round] : null].map((said) =>
                    said ? (
                      <span key={said} className="block text-sm font-normal text-muted-foreground"><KeepWhole>{said}</KeepWhole></span>
                    ) : null,
                  )}
                </th>
                <td className={cell}>
                  <StepTrack
                    span={span}
                    marks={[{ id: "afterFiledOn", day: 0 }, ...r.steps].map((s) => ({
                      ...s,
                      look: look(s.id),
                      name: short(s.id),
                      when: s.id === "afterFiledOn" ? "The first step" : `Day ${formatInt(s.day)} from the filing`,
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
