import type { ReactNode } from "react";

import { formatDeadlineDate } from "./case-card.utils";
import type { LastUpdate } from "@convex/lib/lastUpdates";

/** The last USCIS update on a case, as the list says it: its day, silent in blue, and whose account showed it when the firm didn't save it. */
export function LastUpdateText({ update }: { update: LastUpdate & { lastOn: string } }): ReactNode {
  return (
    <>
      <span className="font-mono">{formatDeadlineDate(update.lastOn)}</span>
      {update.silent ? <span className="text-data-info-ink">{" "}silent</span> : null}
      {update.from === "client" ? <span className="text-muted-foreground">{" "}shown by client</span> : null}
    </>
  );
}
