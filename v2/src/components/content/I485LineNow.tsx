import { ComparisonTable } from "@/components/content/ComparisonTable";
import { KeepWhole } from "@/components/ui/keep-whole";
import { bulletinMonthLabel } from "@/lib/bulletinNext";
import { cutoffLabel } from "@convex/lib/perm/calculators/priorityDate";
import { getNewestBulletin } from "@/lib/db/bulletin";
import { getI485Cells, getI485Releases, getI485Trend } from "@/lib/db/publicData";
import { getEbAwaitingVisa, getI485Offices } from "@/lib/db/uscisQuarterly";
import { formatInt } from "@/lib/format";
import { computeI485Position } from "@/lib/i485/position";
import { postingRecord } from "@/lib/i485/releases";
import { parseCutoff } from "@/lib/perm";
import { quartersOfWork } from "@/lib/uscisQuarterlyShape";
import { longDate } from "@convex/lib/months";

/**
 * The inventory guide's figures about the line, each from the reader its own page uses (the inventory, the newest visa
 * bulletin, the awaiting-visa count and the quarterly office file), each naming the day it's as of.
 *
 *   <I485LineNow part="example" />
 */

/** The lines the table sets against the newest final action dates: name, bulletin category and column, inventory country and category. */
const LINES = [
  ["EB-2 India", "EB2", "india", "India", "EB2"],
  ["EB-3 India", "EB3", "india", "India", "EB3"],
  ["EB-2 China", "EB2", "china", "China", "EB2"],
  ["EB-3 China", "EB3", "china", "China", "EB3"],
  ["EB-2 rest of world", "EB2", "worldwide", "Rest of the World", "EB2"],
  ["EB-3 rest of world", "EB3", "worldwide", "Rest of the World", "EB3"],
] as const;

const range = (low: number, high: number) => (low === high ? formatInt(low) : `${formatInt(low)} to ${formatInt(high)}`);

async function inventory() {
  const [cells, trend] = await Promise.all([getI485Cells(), getI485Trend()]);
  const asOf = trend.at(-1)?.asOf;
  return asOf ? { cells, release: `${longDate(asOf) ?? asOf} release` } : null;
}

async function Awaiting() {
  const data = await getEbAwaitingVisa();
  const n = data?.cells.find((c) => c.country === "India" && c.category === "EB2")?.count;
  if (!data || n === undefined) return <KeepWhole>{"a count USCIS publishes separately"}</KeepWhole>;
  return <KeepWhole>{`${formatInt(n)} approved petitions waiting as of ${bulletinMonthLabel(data.asOf)}`}</KeepWhole>;
}

async function Released() {
  const record = postingRecord(await getI485Releases());
  return record ? <KeepWhole>{record}</KeepWhole> : null;
}

async function Flow() {
  const data = await getI485Offices();
  const t = data?.total;
  const quarters = t ? quartersOfWork(t) : null;
  if (!data || !t || quarters === null || t.empApproved === null || t.empDenied === null || t.empPending === null) {
    return <KeepWhole>{"The newest quarter's counts are on the office page."}</KeepWhole>;
  }
  return (
    <KeepWhole>{`In the quarter to ${longDate(data.quarterEnd) ?? data.quarterEnd}, its offices approved ${formatInt(t.empApproved)} employment-based I-485s and denied ${formatInt(t.empDenied)}, and ${formatInt(t.empPending)} were pending at the end of it: about ${quarters.toFixed(1)} quarters of work at that quarter's pace.`}</KeepWhole>
  );
}

async function CurrentTable() {
  const [held, bulletin] = await Promise.all([inventory(), getNewestBulletin()]);
  if (!held || !bulletin) return null;
  const month = bulletinMonthLabel(bulletin.month);
  return (
    <>
      <p className="my-4 leading-relaxed">
        <KeepWhole>{`Set against the ${month} final action dates, the ${held.release} held:`}</KeepWhole>
      </p>{" "}
      <ComparisonTable
        headers={["Line", `Final action date, ${month}`, "Pending I-485s with an earlier priority date"]}
        rows={LINES.map(([line, category, column, country, inventoryCategory]) => {
          const cutoff = parseCutoff(bulletin.finalAction[category]?.[column]);
          const at =
            cutoff?.kind === "date"
              ? computeI485Position(held.cells, country, inventoryCategory, Number(cutoff.iso.slice(0, 4)), Number(cutoff.iso.slice(5, 7)))
              : null;
          return [<KeepWhole key={line}>{line}</KeepWhole>, cutoffLabel(cutoff), at ? range(at.low, at.high) : "No date to count before"];
        })}
      />
    </>
  );
}

export async function I485LineNow({ part }: { part: "total" | "example" | "current" | "awaiting" | "flow" | "released" }) {
  if (part === "awaiting") return <Awaiting />;
  if (part === "flow") return <Flow />;
  if (part === "released") return <Released />;
  if (part === "current") return <CurrentTable />;
  const held = await inventory();
  const india = held ? computeI485Position(held.cells, "India", "EB2", 2013, 1) : null;
  if (!held || !india) return null;
  if (part === "total") {
    return <KeepWhole>{`${range(india.categoryLow, india.categoryHigh)} pending I-485s in the ${held.release}`}</KeepWhole>;
  }
  return (
    <KeepWhole>{`For India, EB-2, January 2013, the ${held.release} put ${range(india.low, india.high)} ahead and ${range(india.behindLow, india.behindHigh)} behind.`}</KeepWhole>
  );
}
