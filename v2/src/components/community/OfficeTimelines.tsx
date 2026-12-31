import type { FunctionReturnType } from "convex/server";

import type { api } from "@convex/_generated/api";
import { FinePrint } from "@/components/data/FinePrint";
import { PageSection } from "@/components/data/PageSection";
import { NoteBanner } from "@/components/ui/note";
import { PagedTable } from "@/components/ui/paged-table";
import { basisOf, CATEGORIES, COUNTRIES, DATE_FIELDS, DETAIL_DATES, FIGURE_DATES, OFFICE_STOPS, shareProgress, TIMELINE_LAG } from "@/lib/communityTimeline";
import type { StepFigure } from "@/lib/reportedSummary";
import { formatInt } from "@/lib/format";
import { isCenter, type UscisOffice } from "@/lib/uscisOffices";
import { OfficeGroupPanel } from "@/components/uscis/OfficeGroups";

import { ShareTimelineOnTap } from "./ShareTimelineOnTap";
import { StepsByStage } from "./StepFigures";
import { AccountCodes, contactsText, h4Text, rfeText, updatesText } from "./TimelineBoard";
import { KeepWhole } from "@/components/ui/keep-whole";
import { shortMonthName } from "@/lib/dolFormat";

/**
 * "Timelines people shared from this office": what happened to I-485s at one USCIS office, as the people waiting
 * report it (convex/communityTimelines.ts, `office`), with the form to add one.
 *
 * SELF-REPORTED, AND SAID SO. USCIS publishes a pile and a quarter's decisions per office, never a wait. These
 * rows fill that gap from visitors, so the section says whose they are (in its fold, "How these timelines are
 * checked") and keeps them apart from USCIS's counts above it.
 *
 * THE FLOORS ARE THE QUERY'S AND THE BUILD'S. The query sends rows only once three people at the office have shared
 * theirs, and approved timelines only; every figure is the hourly build's (scripts/lib_reported_summary.py), a
 * median only over five. So this component can't print a row or a figure by mistake. A read that failed is named
 * as a failed read (`view` is null), never drawn as "nobody has shared".
 *
 * ONE GROUP AT A TIME. Employment-based and family-based timelines are listed apart, each in its own group's part
 * (src/components/uscis/OfficeGroups.tsx), as every figure over them is: a row with no category is employment-based.
 */

export type OfficeTimelineView = FunctionReturnType<typeof api.communityTimelines.office>;
type OfficeTimelineRow = OfficeTimelineView["rows"][number];

const label = <T extends { id: string; label: string }>(list: readonly T[], id: string | null) =>
  id ? (list.find((x) => x.id === id)?.label ?? id) : "";

const STOP_NAME = Object.fromEntries(DATE_FIELDS.map((f) => [f.id, f.short as string])) as Record<string, string>;

/** "40 days", or nothing. */
const stopText = (day: number | null): string => (day === null ? "" : `${formatInt(day)} ${day === 1 ? "day" : "days"}`);

const place = (o: UscisOffice) => (isCenter(o) ? `the ${o.name}` : `the ${o.name} office`);

const TIMELINE_HEAD = "px-3 py-3 text-sm font-bold";

/** One group's shared timelines: the month each I-485 was filed, then the days to each step. */
function TimelineRows({ office, name, rows }: { office: UscisOffice; name: string; rows: readonly OfficeTimelineRow[] }) {
  return (
    <PagedTable
      label={`${name} timelines shared from ${place(office)}`}
      className="mt-6"
      boxClassName="border-t-2 border-[var(--object-border)]"
      tableClassName="w-full min-w-[880px] border-collapse text-left text-base"
      caption={
        <caption className="sr-only">
          {`${name} timelines people shared from ${place(office)}`}
          <KeepWhole>{": the month the I-485 was filed, then the days to each step"}</KeepWhole>
        </caption>
      }
      headClassName="bg-sage"
      noun="timelines"
      columns={[
        { label: <KeepWhole>{"I-485 filed"}</KeepWhole>, sortLabel: "I-485 filed", className: TIMELINE_HEAD, keys: rows.map((r) => r.filedMonth), date: true, descending: true },
        { label: "Category", className: TIMELINE_HEAD, keys: rows.map((r) => label(CATEGORIES, r.category)) },
        { label: "Country", className: TIMELINE_HEAD, keys: rows.map((r) => label(COUNTRIES, r.country)) },
        ...OFFICE_STOPS.map((id) => ({
          label: STOP_NAME[id] ?? id,
          className: TIMELINE_HEAD,
          keys: rows.map((r) => r.stops.find((s) => s.id === id)?.day ?? null),
        })),
        { label: "Account updates", className: TIMELINE_HEAD },
      ]}
      rows={rows.map((r, i) => (
            <tr key={i} className="border-t-2 border-border/40 align-top">
              <th scope="row" className="px-3 py-3 text-left font-normal tabular-nums">
                {r.filedMonth ? `${shortMonthName(r.filedMonth)} ` : "No month yet "}
                {r.rfe ? (
                  <span className="block text-sm text-muted-foreground">
                    <KeepWhole>{`${rfeText({ form: "i485", ...r.rfe })} `}</KeepWhole>
                  </span>
                ) : null}{" "}
                {/* Optional: a backend older than Dec 26 2026 sends none. */}
                {(r.figures ?? []).map((f) => (
                  <span key={f.id} className="block text-sm text-muted-foreground">
                    <KeepWhole>{`${DETAIL_DATES.find((d) => d.id === f.id)?.short ?? label(FIGURE_DATES, f.id)}, day ${formatInt(f.day)} `}</KeepWhole>
                  </span>
                ))}
              </th>
              <td className="px-3 py-3">
                {`${label(CATEGORIES, r.category)} `}
                {r.applicant === "dependent" ? <span className="block text-sm text-muted-foreground">a dependent&apos;s case</span> : null}{" "}
                {r.interview === "waived" ? <span className="block text-sm text-muted-foreground">interview waived</span> : null}{" "}
                {r.covered ? <span className="block text-sm text-muted-foreground"><KeepWhole>{"one interview for the I-130 and the I-485"}</KeepWhole></span> : null}{" "}
                {r.contacts ? <span className="block text-sm text-muted-foreground">{`${contactsText(r.contacts)} `}</span> : null}{" "}
                {/* Optional: a backend older than Nov 18 2026 sends no H-4. */}
                {r.h4 ? <span className="block text-sm text-muted-foreground">{`${h4Text(r.h4)} `}</span> : null}
              </td>
              <td className="px-3 py-3">{`${label(COUNTRIES, r.country)} `}</td>
              {r.stops.map((s) => (
                <td key={s.id} className="px-3 py-3 tabular-nums">
                  {`${stopText(s.day)} `}
                </td>
              ))}
              <td className="px-3 py-3">{`${updatesText(r.updates)} `}</td>
            </tr>
          ))}
    />
  );
}

export function OfficeTimelines({
  office,
  view,
  steps = null,
  familySteps = null,
  bare = false,
}: {
  office: UscisOffice;
  view: OfficeTimelineView | null;
  /**
   * This office's steps from the hourly build's summary, which counts these timelines with every other source (D7,
   * Nov 25 2026), when none has a figure yet: each step's count is listed here, under the timelines. An empty list is
   * an office too few people have reported for a summary, and shows nothing (a line saying only that nothing is known
   * yet went, Dec 13 2026). Null when the page already shows the office's figures.
   */
  steps?: readonly StepFigure[] | null;
  /** The office's family-based steps, the same way: listed while none has a figure, null when the page shows them. */
  familySteps?: readonly StepFigure[] | null;
  /** Inside a part that already shows the title and the count. */
  bare?: boolean;
}) {
  const sharePath = `/i485-by-field-office/${office.slug}#timelines`;
  const rows = view?.rows ?? [];
  const byGroup = [
    {
      group: "employment" as const,
      name: "Employment-based",
      rows: rows.filter((r) => basisOf(r.category) === "employment"),
      steps,
      title: "Each step of the I-485",
    },
    {
      group: "family" as const,
      name: "Family-based",
      rows: rows.filter((r) => basisOf(r.category) === "family"),
      steps: familySteps,
      title: "Each step of a family-based I-485",
    },
  ];
  return (
    <PageSection
      id="timelines"
      title={`Timelines people shared from ${place(office)}`}
      className="scroll-mt-24"
      bare={bare}
      foldOnPhone
      foldLine={view === null ? undefined : view.total === 0 ? "None shared yet." : `${formatInt(view.total)} ${view.total === 1 ? "timeline" : "timelines"} so far.`}
    >
      {view === null ? (
        <NoteBanner alert className="max-w-2xl">
          <p>The shared timelines can&apos;t be read right now. Try again in a few minutes.</p>
        </NoteBanner>
      ) : view.total === 0 ? (
        <p className="max-w-2xl text-base leading-relaxed text-soft">
          Nobody has shared a timeline from {place(office)} yet. Yours would be the first.
        </p>
      ) : view.shared < view.opensAt ? null : (
        <p className="max-w-2xl text-base leading-relaxed text-soft">
          <b className="font-semibold text-foreground">
            {formatInt(view.total)} {view.total === 1 ? "timeline" : "timelines"}
          </b>{" "}
          so far{view.capped ? ", counting the newest" : ""}.
        </p>
      )}

      {/* The way in comes before the figures: one folded line, so it costs a phone almost nothing. With nobody yet,
          the line above already says so and invites the first, so no "0 people have shared" goes under it. The count is
          said once: beside the form until enough have shared to open the list, above it from then on. */}
      <ShareTimelineOnTap
        office={office.code}
        sharePath={sharePath}
        shareLabel={`${office.name}'s timelines`}
        progress={view && view.total > 0 && view.shared < view.opensAt ? shareProgress(view, "this office's list") : undefined}
        className="mt-4 max-w-3xl"
      />

      {view && view.total > 0 ? (
        <>
          {byGroup.map((g) =>
            g.steps && g.steps.length ? (
              <OfficeGroupPanel key={`steps-${g.group}`} groups={[g.group]} className="mt-6">
                <StepsByStage steps={g.steps} stages={[{ groups: ["i485"], title: g.title }]} shareHref="#share" />
              </OfficeGroupPanel>
            ) : null,
          )}{" "}
          {/* Optional: a backend older than Nov 17 2026 sends no codes. */}
          <AccountCodes codes={view.codes ?? []} where={`timelines from ${place(office)}`} className="mt-6" />{" "}
          {view.open
            ? byGroup.map((g) =>
                g.rows.length ? (
                  <OfficeGroupPanel key={`rows-${g.group}`} groups={[g.group]}>
                    <TimelineRows office={office} name={g.name} rows={g.rows} />
                  </OfficeGroupPanel>
                ) : null,
              )
            : null}
        </>
      ) : null}{" "}
      {/* How the section's dates are read and checked: one fold at its foot, so the way in and the rows come first. */}
      <FinePrint summary="How these timelines are checked" className="mt-4">
        <p>
          <KeepWhole>
            {"USCIS doesn't publish how long one office takes, so this part comes from people whose I-485 was here. Their dates are self-reported, and each timeline is checked before it shows."}
          </KeepWhole>
        </p>{" "}
        {view && view.total > 0 ? (
          <p>
            <KeepWhole>{`Each step is counted in days from the day the I-485 was filed. ${TIMELINE_LAG}`}</KeepWhole>
          </p>
        ) : null}{" "}
        {view && view.total > 0 && !view.open ? (
          <p>
            The list of rows opens at {view.opensAt} shared timelines, so no one row stands alone. {formatInt(view.shared)} so far.
          </p>
        ) : null}
      </FinePrint>
    </PageSection>
  );
}
