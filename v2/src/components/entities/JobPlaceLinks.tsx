import type { ReactNode } from "react";

import { Fold } from "@/components/ui/fold";
import { keepWhole } from "@/components/ui/keep-whole";
import { NewTabLink } from "@/components/ui/new-tab-link";
import { formatInt } from "@/lib/format";
import { placeLinks } from "@/lib/openJobs";
import type { JobPlace } from "@convex/lib/jobMatch";

/** Places a job shows before the rest fold away. */
const SHOWN = 3;

/** A job open in several places: each place is the link to its own posting. */
export function JobPlaceLinks({ title, places }: { title: string; places: readonly JobPlace[] }): ReactNode {
  const links = placeLinks(places);
  const list = (some: typeof links) => (
    <ul>
      {some.map((l) => (
        <li key={l.url}>
          <NewTabLink href={l.url} inline className="inline-block min-h-11 content-center md:pointer-fine:min-h-0">
            {keepWhole(l.name)}
          </NewTabLink>
        </li>
      ))}
    </ul>
  );
  const rest = links.length - SHOWN;
  return (
    <div role="group" aria-label={`Where ${title} is open`}>
      <p className="text-muted-foreground">{`Open in ${formatInt(links.length)} places`}</p> {list(links.slice(0, SHOWN))}{" "}
      {rest > 0 ? (
        <Fold name="job-places" summary={`${formatInt(rest)} more ${rest === 1 ? "place" : "places"}`}>
          {list(links.slice(SHOWN))}
        </Fold>
      ) : null}
    </div>
  );
}
