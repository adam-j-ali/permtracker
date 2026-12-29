import Link from "next/link";

import { FoldedFigures } from "@/components/ui/phone-table";
import { keepWhole } from "@/components/ui/keep-whole";
import { PagedTable } from "@/components/ui/paged-table";
import { approvedShareOfDecisions } from "@convex/lib/approval";
import type { I765CategoryRow } from "@/lib/db/uscisQuarterly";
import { meetsFloor } from "@/lib/floors";
import { formatInt, formatShareOf } from "@/lib/format";
import { searchRows } from "@/lib/search/rowsHref";
import { I765_LINKS, i765CategoryCode, i765CategoryName } from "@/lib/uscisLoads";

const FIGURE_TH = "px-3 py-3 max-[359px]:px-1.5 text-right text-sm font-bold";
const count = (n: number | null) => (n === null ? "Not given" : formatInt(n));

/** Approved out of approved and denied, once the floor is met. */
const approvedOf = ({ approved, denied }: I765CategoryRow) =>
  approved === null || denied === null || !meetsFloor("share", approved + denied)
    ? null
    : { share: approvedShareOfDecisions(approved, denied)!, words: formatShareOf(approved, approved + denied) };

/** The I-765 by eligibility category in USCIS's newest quarter. */
export function WorkPermitCategories({ rows }: { rows: readonly I765CategoryRow[] }) {
  return (
    <>
      <PagedTable
        label="I-765 by eligibility category"
        noun="categories"
        caption={<caption className="sr-only">Work permit applications by eligibility category: received, approved, denied, the share approved and waiting, from USCIS&apos;s quarterly file</caption>}
        tableClassName="w-full border-collapse text-left text-base sm:min-w-[640px]"
        headClassName="dark border-b border-black bg-[#141414] text-foreground"
        bodyClassName="figure-rows bg-card"
        boxClassName="border-t-2 border-[var(--object-border)]"
        columns={[
          { key: "category", label: "Category", className: "px-3 py-3 max-[359px]:px-1.5 text-sm font-bold", keys: rows.map((r) => i765CategoryName(r.code, r.description)) },
          { key: "waiting", label: "Waiting", className: FIGURE_TH, keys: rows.map((r) => r.pending), descending: true },
          { key: "received", label: "Received", className: FIGURE_TH, keys: rows.map((r) => r.received), descending: true, fold: true },
          { key: "approved", label: "Approved", className: FIGURE_TH, keys: rows.map((r) => r.approved), descending: true, fold: true },
          { key: "denied", label: "Denied", className: FIGURE_TH, keys: rows.map((r) => r.denied), descending: true, fold: true },
          { key: "share", label: "Share approved", className: FIGURE_TH, keys: rows.map((r) => approvedOf(r)?.share ?? null), descending: true },
        ]}
        rows={rows.map((r) => {
          const code = i765CategoryCode(r.code);
          const share = approvedOf(r)?.words ?? "Not given";
          const name = keepWhole(i765CategoryName(r.code, r.description));
          const href = I765_LINKS[r.code];
          return (
            <tr key={r.code}>
              <th scope="row" className="max-sm:align-top">
                {href ? (
                  <Link href={href} className="link inline-flex min-h-11 items-center">
                    {name}
                  </Link>
                ) : (
                  name
                )}{" "}
                {code ? <span className="whitespace-nowrap font-normal text-soft">{code}</span> : null}{" "}
                <FoldedFigures across
                  wrap
                  items={[
                    { key: "received", label: "Received", value: count(r.received) },
                    { key: "approved", label: "Approved", value: count(r.approved) },
                    { key: "denied", label: "Denied", value: count(r.denied) },
                  ]}
                />
              </th>
              <td className="font-bold">{count(r.pending)}{" "}</td>
              <td className="max-sm:hidden">{count(r.received)}{" "}</td>
              <td className="max-sm:hidden">{count(r.approved)}{" "}</td>
              <td className="max-sm:hidden">{count(r.denied)}{" "}</td>
              <td>{share}{" "}</td>
            </tr>
          );
        })}
      />{" "}
      <p className="mt-3 max-w-3xl text-base leading-relaxed">A category can approve more than it received in the quarter, from cases filed earlier.</p>{" "}
      <p className="mt-3 max-w-3xl text-base leading-relaxed">
        <Link href={searchRows("uscis-i765-categories", {})} className="link inline-flex min-h-11 items-center font-semibold">
          Every category and quarter in the search
        </Link>
      </p>
    </>
  );
}
