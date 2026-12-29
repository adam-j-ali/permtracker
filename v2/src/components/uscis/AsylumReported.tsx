import { ShareTimelineOnTap } from "@/components/community/ShareTimelineOnTap";
import { PageSection } from "@/components/data/PageSection";
import { KeepWhole } from "@/components/ui/keep-whole";
import { PagedTable } from "@/components/ui/paged-table";
import { ASYLUM_FIGURE_RULES, ASYLUM_WAIT_LABELS, orMore, type AsylumFigures } from "@/lib/asylumFigures";
import { formatInt } from "@/lib/format";
import { upperFirst } from "@convex/lib/format";
import { longDate } from "@convex/lib/months";
import type { TimelineRoad } from "@convex/lib/timelineShareRoads";
import { ASYLUM_REPORTED_ID, AsylumWaitBars, BarRow, interviewSentence } from "./AsylumWaits";

/** The section in the page's chapters: with figures, and while it only invites. */
export const ASYLUM_REPORTED_LABEL = "Each step, as people report it";
export const ASYLUM_INVITED_LABEL = "Add your asylum dates";

/** What the office decided, in the site's status colours, each named and counted beside its bar. */
const OUTCOMES = [
  { id: "granted", label: "Granted", fill: "bg-chart-green" },
  { id: "referred", label: "Sent to an immigration judge", fill: "bg-chart-yellow" },
  { id: "denied", label: "Denied", fill: "bg-chart-red" },
] as const;

/** The share form opens on the asylum kind alone. */
const ASYLUM_ROAD: TimelineRoad = { route: null, basis: "asylum" };

/**
 * What the asylum cases people share or save here add up to: how long each step took over everyone, then at each asylum office,
 * then how the cases ended. The figures and when one may show are the build's (src/lib/asylumFigures.ts): an office is its
 * medians and "5 or more people", never how many. With nothing that may show yet, it's the invitation to share alone.
 */
export function AsylumReported({ figures }: { figures: AsylumFigures | null }) {
  const share = (
    <div className="mt-6 max-w-3xl">
      <p className="text-base leading-relaxed text-soft">
        <KeepWhole>{"Filed an I-589? Add your dates. No account and no name, and your timeline is never listed: it counts only in totals."}</KeepWhole>
      </p>{" "}
      <ShareTimelineOnTap sharePath="/green-card-timelines" shareLabel="the green card timelines" road={ASYLUM_ROAD} className="mt-2" />
    </div>
  );
  if (!figures) {
    return (
      <PageSection id={ASYLUM_REPORTED_ID} title={ASYLUM_INVITED_LABEL}>
        {share}
      </PageSection>
    );
  }
  const { offices, outcomes } = figures;
  const most = outcomes ? Math.max(outcomes.granted, outcomes.referred, outcomes.denied) : 1;
  const columns = ASYLUM_WAIT_LABELS.filter((w) => offices.some((o) => o.waits[w.id] !== undefined));
  const interview = interviewSentence(figures);
  return (
    <PageSection id={ASYLUM_REPORTED_ID} title="How long each asylum step took">
      {interview ? (
        <p className="mt-3 max-w-3xl text-base leading-relaxed text-soft" data-answer="">
          <KeepWhole>{interview}</KeepWhole>
        </p>
      ) : null}{" "}
      <AsylumWaitBars figures={figures} />{" "}
      {offices.length > 0 ? (
        <>
          <h3 id="asylum-each-office" className="mt-8 font-heading text-lg font-bold">
            At each asylum office
          </h3>{" "}
          <p className="mt-1 max-w-3xl text-base leading-relaxed text-soft">
            {`The middle wait in weeks, each from ${ASYLUM_FIGURE_RULES.minPeople} or more people. A dash means there isn't enough to show for that step yet.`}
          </p>{" "}
          <PagedTable
            label="The middle wait at each asylum office"
            className="mt-3 max-w-3xl"
            tableClassName="w-full border-collapse text-sm sm:text-base"
            caption={<caption className="sr-only">At each asylum office</caption>}
            headClassName="border-b-2 border-border text-left"
            noun="offices"
            columns={[
              { label: "Office", className: "py-2 pr-2 sm:px-3", keys: offices.map((o) => o.name) },
              ...columns.map((c) => ({ label: c.label, className: "px-2 py-2 text-right sm:px-3", keys: offices.map((o) => o.waits[c.id] ?? null), descending: true })),
            ]}
            rows={offices.map((o) => (
                  <tr key={o.id} className="border-b border-border">
                    <th scope="row" className="py-3 pr-2 text-left font-semibold whitespace-nowrap sm:px-3">{o.name}{" "}</th>
                    {columns.map((c) => {
                      const weeks = o.waits[c.id];
                      return (
                        <td key={c.id} className="px-2 py-3 text-right tabular-nums sm:px-3">
                          {weeks === undefined ? (
                            <>
                              <span aria-hidden="true">-</span>{" "}
                              <span className="sr-only">Not enough yet</span>
                            </>
                          ) : (
                            formatInt(weeks)
                          )}{" "}
                        </td>
                      );
                    })}
                  </tr>
                ))}
          />
        </>
      ) : null}{" "}
      {outcomes ? (
        <>
          <h3 className="mt-8 font-heading text-lg font-bold">How the reported cases ended</h3>{" "}
          <p className="mt-1 max-w-3xl text-base leading-relaxed text-soft">
            {`${orMore(outcomes.total)} decisions at all asylum offices together, as of ${longDate(outcomes.asOf) ?? outcomes.asOf}. These are only the cases people reported, so they don't say how often asylum is granted.`}
          </p>{" "}
          <dl className="mt-4 max-w-2xl space-y-3">
            {OUTCOMES.map((o) => (
              <BarRow key={o.id} name={o.label} figure={upperFirst(orMore(outcomes[o.id]))} width={(outcomes[o.id] / Math.max(1, most)) * 100} fill={o.fill} />
            ))}
          </dl>
        </>
      ) : null}{" "}
      {share}
    </PageSection>
  );
}
