import { Fragment, type ReactNode } from "react";
import { UscisQuarterlySource } from "@/components/uscis/UscisQuarterlySource";
import { SealCheckIcon, TrayIcon, UsersIcon, XCircleIcon } from "@phosphor-icons/react/ssr";

import { Figure, FigureRow } from "@/components/data/FigureRow";
import { FinePrint } from "@/components/data/FinePrint";
import { LineChart } from "@/components/numbers/LineChart";
import { NoteBanner } from "@/components/ui/note";
import { KeepWhole } from "@/components/ui/keep-whole";
import { formatInt } from "@/lib/format";
import { approvalPaceWords, officeFormFigures, type OfficeFormFigure, type OfficeFormHere, type OfficeFormQuarter } from "@/lib/officeFormCounts";
import { quarterMonths } from "@/lib/uscisQuarterlyShape";
import { monthYear } from "@convex/lib/months";
import { SECTION_TITLE } from "@/lib/pageTitle";

/** Each figure's small mark: what came in, what was approved or denied, and who's still waiting. */
const ICONS: Record<OfficeFormFigure["key"], ReactNode> = {
  received: <TrayIcon weight="bold" className="text-primary-text" />,
  approved: <SealCheckIcon weight="bold" className="text-primary-text" />,
  denied: <XCircleIcon weight="bold" className="text-primary-text" />,
  pending: <UsersIcon weight="bold" className="text-primary-text" />,
};

/** The counts a history draws: what's still waiting, and what the office approved. */
const LINES = [
  { key: "pending", heading: "Pending at each quarter's end" },
  { key: "approved", heading: "Approved in each quarter" },
] as const;

/** The office's quarters over time, a line each; a withheld cell is left off its line, never drawn as zero. */
function OfficeHistory({ title, office, history }: { title: string; office: string; history: readonly OfficeFormQuarter[] }) {
  const drawn = LINES.map((l) => {
    const points = history.flatMap((q) => {
      const value = q[l.key];
      return value === null ? [] : [{ date: q.quarterEnd, value }];
    });
    return { ...l, points, withheld: history.length - points.length };
  // A pile that stood at zero every quarter is an office that only decides: a flat line along the floor says nothing.
  }).filter((l) => l.points.length > 2 && !(l.key === "pending" && l.points.every((p) => p.value === 0)));
  if (drawn.length === 0) return null;
  return (
    <div className="mt-6 grid grid-cols-1 gap-8 lg:grid-cols-2 [&>*]:min-w-0">
      {drawn.map((l) => (
        <div key={l.key}>
          <h3 className="font-heading text-lg font-bold">{l.heading}</h3>{" "}
          <p className="mt-1 text-sm text-muted-foreground">Each quarter is dated by its last month.</p>{" "}
          <LineChart
            className="mt-3"
            points={l.points}
            label={`${title}, ${office}: ${l.heading.toLowerCase()}`}
            noun="cases"
            dateLabel={(d) => monthYear(d.slice(0, 7)) ?? d}
            xTicks={2}
          />{" "}
          {l.withheld > 0 ? (
            <p className="mt-1 text-sm text-muted-foreground">Quarters USCIS withheld are left off the line.</p>
          ) : null}
        </div>
      ))}
    </div>
  );
}

/**
 * One form at one office, from USCIS's quarterly office file: the four counts against the quarter before. `here` is
 * undefined when the file couldn't be read, which the section says; the page leaves it out when the office isn't listed.
 */
export function OfficeFormSection({
  id,
  title,
  what,
  office,
  here,
  history = [],
  counted,
  children,
}: {
  id: string;
  title: string;
  /** The applications in the plural, with the form: "Applications for naturalization (Form N-400)". */
  what: string;
  /** The office as a sentence names it: "the Houston field office". */
  office: string;
  here: OfficeFormHere | undefined;
  /** Every quarter held for this office, oldest first; three or more are drawn as lines over time. */
  history?: readonly OfficeFormQuarter[];
  /** What the counts add together, the fine print's first sentence. */
  counted: string;
  children?: ReactNode;
}) {
  if (!here) {
    return (
      <NoteBanner alert className="mt-12 max-w-2xl">
        <p>
          <KeepWhole>{`USCIS's counts for this office can't be read right now: ${title}. Try again in a few minutes.`}</KeepWhole>
        </p>
      </NoteBanner>
    );
  }
  const { now, before } = here;
  const pace = approvalPaceWords(now, history);
  return (
    <section id={id} className="mt-12 scroll-mt-24" aria-labelledby={`${id}-h`}>
      <h2 id={`${id}-h`} className={SECTION_TITLE}>
        <KeepWhole>{title}</KeepWhole>
      </h2>{" "}
      <p className="mt-2 max-w-3xl text-base leading-relaxed text-muted-foreground">
        <KeepWhole>
          {`${what} at ${office} in ${quarterMonths(now.fy, now.quarter)}, by USCIS's own count${
            before ? `, each against ${quarterMonths(before.fy, before.quarter)}` : ""
          }.`}
        </KeepWhole>
      </p>{" "}
      <FigureRow className="mt-4">
        {officeFormFigures(here).map((f) => (
          <Fragment key={f.key}>
            <Figure
              kind="official"
              label={f.label}
              icon={ICONS[f.key]}
              value={f.value === null ? "Withheld" : formatInt(f.value)}
              trend={f.trend}
            />{" "}
          </Fragment>
        ))}
      </FigureRow>{" "}
      {pace ? (
        <p className="mt-4 max-w-3xl text-lg leading-relaxed">
          <KeepWhole>{pace}</KeepWhole>
        </p>
      ) : null}{" "}
      <OfficeHistory title={title} office={office} history={history} />{" "}
      {children}{" "}
      <FinePrint summary="What these counts mean, and their source" className="mt-3">
        <p>
          <KeepWhole>
            {`${counted} Pending means still waiting on the quarter's last day. “Withheld” is a cell USCIS prints as D because it holds one to nine cases. This compares how busy the office is; it doesn't tell you how long one application will take.`}
          </KeepWhole>
        </p>{" "}
        <p>
          Source: <UscisQuarterlySource asOf={now.quarterEnd} />.
        </p>
      </FinePrint>
    </section>
  );
}
