import { Fragment, type ReactNode } from "react";

import { FinePrint } from "@/components/data/FinePrint";
import { keepWhole } from "@/components/ui/keep-whole";
import { sheetFor } from "@/lib/communitySheets";
import { reportedIn, sourcesIn } from "@/lib/reportedCases";
import { emailStamp } from "@/lib/time";

/**
 * The fold above a list of cases people reported: where they come from, that nobody checked them, how a case found
 * twice is counted, and a link to each source with a public page. The office and consulate pages share it.
 */
export function ReportedCaseSources({
  cases,
  builtAt,
  children,
}: {
  cases: readonly { sources: string[] }[];
  builtAt: number | null;
  /** The page's own last line, about its figures. */
  children?: ReactNode;
}) {
  const sources = sourcesIn(cases);
  const sheets = sources.map(sheetFor).filter((s) => s !== undefined);
  return (
    <FinePrint summary="Where these cases come from, and how they're counted">
      {/* Sheet names carry form names ("I-485 Status Update Sheet"), so the line keeps them whole. */}
      <p>{keepWhole(`Reported in ${reportedIn(sources)}.`)}</p>{" "}
      <p>
        Nothing here is checked. People with a fast or a stuck case are likelier to report it. A case reported in two
        places is counted once when three of its dates match, and names, usernames and receipt numbers stay where they
        were posted.
        {builtAt ? ` Updated ${emailStamp(builtAt)}.` : ""}
      </p>{" "}
      {sheets.length > 0 ? (
        <p className="flex flex-wrap gap-x-6">
          {sheets.map((s) => (
            <Fragment key={s.key}>
              <a href={s.url} target="_blank" rel="noopener noreferrer" className="link inline-flex min-h-11 items-center">
                Open the {s.name} sheet
              </a>{" "}
            </Fragment>
          ))}
        </p>
      ) : null}{" "}
      {children}
    </FinePrint>
  );
}
