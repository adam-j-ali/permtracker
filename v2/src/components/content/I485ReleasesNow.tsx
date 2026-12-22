import { ComparisonTable } from "@/components/content/ComparisonTable";
import { KeepWhole } from "@/components/ui/keep-whole";
import { getI485Trend } from "@/lib/db/publicData";
import { formatInt } from "@/lib/format";
import { longDate } from "@convex/lib/months";

/** The guide's table starts where its text says the site's captures do. */
const FIRST_RELEASE = "2025-12-01";

/**
 * USCIS's I-485 inventory releases since December 2025, the newest first in words and in a table, so the guide
 * never names an older release as the newest.
 *
 *   <I485ReleasesNow />
 */
export async function I485ReleasesNow() {
  const releases = (await getI485Trend()).filter((r) => r.asOf >= FIRST_RELEASE).reverse();
  const [latest, previous] = releases;
  const oldest = releases.at(-1);
  if (!latest || !previous || !oldest) return null;
  const day = (asOf: string) => longDate(asOf) ?? asOf;
  const against = (other: (typeof releases)[number]) =>
    `${latest.total >= other.total ? "up" : "down"} from ${formatInt(other.total)} in the ${day(other.asOf)} release`;
  return (
    <>
      <p className="my-4 leading-relaxed">
        <KeepWhole>{`USCIS's ${day(latest.asOf)} release counted ${formatInt(latest.total)} pending employment-based I-485s. That's ${against(previous)}${oldest === previous ? "" : ` and ${against(oldest)}`}.`}</KeepWhole>
      </p>{" "}
      <ComparisonTable
        headers={["USCIS release, as of", "Pending employment-based I-485s"]}
        rows={releases.map((r) => [day(r.asOf), formatInt(r.total)])}
      />
    </>
  );
}
