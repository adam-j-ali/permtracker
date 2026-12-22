import { ComparisonTable } from "@/components/content/ComparisonTable";
import { KeepWhole } from "@/components/ui/keep-whole";
import { getI485Cells, getI485Trend } from "@/lib/db/publicData";
import { formatInt } from "@/lib/format";
import { computeI485Position } from "@/lib/i485/position";
import { longDate } from "@convex/lib/months";

/**
 * The inventory guide's worked figures, counted from USCIS's newest release with the queue page's own arithmetic, each
 * sentence naming the release it came from.
 *
 *   <I485LineNow part="example" />
 */

/** The November 2026 bulletin's final action dates the table is set against: line, country, category, year, month, day. */
const CUTOFFS = [
  ["EB-2 India", "India", "EB2", 2013, 11, "Nov 1, 2013"],
  ["EB-3 India", "India", "EB3", 2014, 1, "Jan 22, 2014"],
  ["EB-2 China", "China", "EB2", 2021, 10, "Oct 1, 2021"],
  ["EB-3 China", "China", "EB3", 2022, 1, "Jan 22, 2022"],
  ["EB-2 rest of world", "Rest of the World", "EB2", 2025, 4, "Apr 1, 2025"],
  ["EB-3 rest of world", "Rest of the World", "EB3", 2024, 6, "Jun 15, 2024"],
] as const;

const range = (low: number, high: number) => (low === high ? formatInt(low) : `${formatInt(low)} to ${formatInt(high)}`);

export async function I485LineNow({ part }: { part: "total" | "example" | "current" }) {
  const [cells, trend] = await Promise.all([getI485Cells(), getI485Trend()]);
  const asOf = trend.at(-1)?.asOf;
  const india = computeI485Position(cells, "India", "EB2", 2013, 1);
  if (!asOf || !india) return null;
  const release = `${longDate(asOf) ?? asOf} release`;

  if (part === "total") {
    return <KeepWhole>{`${range(india.categoryLow, india.categoryHigh)} pending I-485s in the ${release}`}</KeepWhole>;
  }
  if (part === "example") {
    return (
      <KeepWhole>{`For India, EB-2, January 2013, the ${release} put ${range(india.low, india.high)} ahead and ${range(india.behindLow, india.behindHigh)} behind.`}</KeepWhole>
    );
  }
  return (
    <>
      <p className="my-4 leading-relaxed">
        <KeepWhole>{`Set against the November 2026 final action dates, the ${release} held:`}</KeepWhole>
      </p>{" "}
      <ComparisonTable
        headers={["Line", "Final action date, November 2026", "Pending I-485s with an earlier priority date"]}
        rows={CUTOFFS.map(([line, country, category, year, month, printed]) => {
          const at = computeI485Position(cells, country, category, year, month);
          return [<KeepWhole key={line}>{line}</KeepWhole>, printed, at ? range(at.low, at.high) : "Not published"];
        })}
      />
    </>
  );
}
