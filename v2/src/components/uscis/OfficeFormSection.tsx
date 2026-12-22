import { Fragment, type ReactNode } from "react";
import { SealCheckIcon, TrayIcon, UsersIcon, XCircleIcon } from "@phosphor-icons/react/ssr";

import { Figure, FigureRow } from "@/components/data/FigureRow";
import { FinePrint } from "@/components/data/FinePrint";
import { NoteBanner } from "@/components/ui/note";
import { KeepWhole } from "@/components/ui/keep-whole";
import { formatInt } from "@/lib/format";
import { formatAsOf } from "@/lib/dolFormat";
import { officeFormFigures, type OfficeFormFigure, type OfficeFormHere } from "@/lib/officeFormCounts";
import { quarterMonths } from "@/lib/uscisQuarterlyShape";

/** Each figure's small mark: what came in, what was approved or denied, and who's still waiting. */
const ICONS: Record<OfficeFormFigure["key"], ReactNode> = {
  received: <TrayIcon weight="bold" className="text-primary-text" />,
  approved: <SealCheckIcon weight="bold" className="text-primary-text" />,
  denied: <XCircleIcon weight="bold" className="text-primary-text" />,
  pending: <UsersIcon weight="bold" className="text-primary-text" />,
};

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
  return (
    <section id={id} className="mt-12 scroll-mt-24" aria-labelledby={`${id}-h`}>
      <h2 id={`${id}-h`} className="font-heading text-2xl font-bold">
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
      {children}{" "}
      <FinePrint summary="What these counts mean, and their source" className="mt-3">
        <p>
          <KeepWhole>
            {`${counted} Pending means still waiting on the quarter's last day. “Withheld” is a cell USCIS prints as D because it holds one to nine cases. This compares how busy the office is; it doesn't tell you how long one application will take.`}
          </KeepWhole>
        </p>{" "}
        <p>
          Source: USCIS, {now.sourceFile}, through {formatAsOf(now.quarterEnd)}.
        </p>
      </FinePrint>
    </section>
  );
}
