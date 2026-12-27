import { formatInt } from "@/lib/format";
import { PAGE_MAX } from "@/lib/search/query";

/**
 * Under a list whose pages stop at PAGE_MAX (80,401 employers at 25 a page is 3,217 pages): one line saying how to
 * reach the rest, `narrow` where a list has its own ways. Nothing when every page fits.
 */
export function PageCapNote({ total, per, narrow = "Narrow the search or add a filter" }: { total: number; per: number; narrow?: string }) {
  if (Math.ceil(total / per) <= PAGE_MAX) return null;
  return (
    <p className="mt-3 text-center text-sm text-soft">
      {`The list stops at page ${formatInt(PAGE_MAX)}. ${narrow} to reach the rest.`}
    </p>
  );
}
