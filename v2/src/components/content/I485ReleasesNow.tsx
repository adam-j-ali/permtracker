import { ComparisonTable } from "@/components/content/ComparisonTable";
import { KeepWhole } from "@/components/ui/keep-whole";
import { getI485Releases, getI485Trend } from "@/lib/db/publicData";
import { formatInt } from "@/lib/format";
import { shortNote, wholeBefore } from "@/lib/i485/releases";
import { longDate } from "@convex/lib/months";

/** The guide's table starts where its text says the site's captures do. */
const FIRST_RELEASE = "2025-12-01";

const day = (iso: string) => longDate(iso) ?? iso;

/**
 * USCIS's I-485 inventory releases since December 2025, the newest first in words and in a table, so the guide
 * never names an older release as the newest.
 *
 *   <I485ReleasesNow />
 */
export async function I485ReleasesNow() {
  const [trend, posting] = await Promise.all([getI485Trend(), getI485Releases()]);
  const releases = trend.filter((r) => r.asOf >= FIRST_RELEASE).reverse();
  const postedOn = new Map(posting.map((r) => [r.asOf, `${day(r.posted)}, ${formatInt(r.days)} ${r.days === 1 ? "day" : "days"} later`]));
  const latest = releases[0];
  const oldest = releases.at(-1);
  if (!latest || !oldest || latest === oldest) return null;
  const previous = wholeBefore(trend, latest);
  const against = (other: (typeof releases)[number]) =>
    `${latest.total >= other.total ? "up" : "down"} from ${formatInt(other.total)} in the ${day(other.asOf)} release`;
  return (
    <>
      <p className="my-4 leading-relaxed">
        <KeepWhole>
          {[
            `USCIS's ${day(latest.asOf)} release counted ${formatInt(latest.total)} pending employment-based I-485s.`,
            previous && `That's ${against(previous)}${previous.asOf <= oldest.asOf ? "" : ` and ${against(oldest)}`}.`,
            ...releases.map(shortNote),
          ]
            .filter(Boolean)
            .join(" ")}
        </KeepWhole>
      </p>{" "}
      <ComparisonTable
        headers={["Counted by USCIS on", ...(postedOn.size > 0 ? ["Posted on"] : []), "Pending employment-based I-485s"]}
        rows={releases.map((r) => [day(r.asOf), ...(postedOn.size > 0 ? [postedOn.get(r.asOf) ?? "Not recorded"] : []), formatInt(r.total)])}
      />
    </>
  );
}
