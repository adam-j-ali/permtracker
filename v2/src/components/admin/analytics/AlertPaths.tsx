import type { Growth } from "@convex/lib/growthShape";
import { BarRows } from "@/components/data/BarRows";
import { alertPaths, daysEnding, type AlertPath } from "@/lib/admin/growth";
import { formatInt } from "@/lib/format";
import { Part } from "./Part";
import { ALERT_KIND, perHundred } from "./words";

/** "Seen 8,210 times, started 240. 2 of every 100 seen were sent. 140 confirmed", each part only where there's something to count it from. */
function pathWords(p: AlertPath): string {
  const rate = p.seen > 0 ? `${perHundred(p.sent, p.seen)} seen were sent. ` : "";
  return `Seen ${formatInt(p.seen)} times, started ${formatInt(p.started)}. ${rate}${formatInt(p.confirmed)} confirmed`;
}

/** Each alert's own path: its form coming into view, started, sent, and the alerts confirmed. */
export function AlertPaths({ growth }: { growth: Growth }) {
  const paths = alertPaths(daysEnding(growth, 7, 1));
  return (
    <Part
      id="alert-paths-h"
      title="Each alert, from its form to a follow"
      note="The last 7 whole days, ending yesterday. The bar is how many forms were sent. Confirmed also counts alerts set another way, such as in an account."
    >
      {paths === null || paths.length === 0 ? (
        <p className="text-base text-muted-foreground">Waiting for a full week of counts.</p>
      ) : (
        <BarRows
          rows={paths.map((p) => ({ key: p.kind, label: ALERT_KIND[p.kind], sub: pathWords(p), value: p.sent, text: formatInt(p.sent), tone: "blue" as const }))}
          label="How often each alert's form was sent"
        />
      )}
    </Part>
  );
}
