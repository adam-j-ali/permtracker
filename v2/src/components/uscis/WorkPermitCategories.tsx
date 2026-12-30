import { IntentLink } from "@/components/ui/intent-link";

import { FiguresTable } from "@/components/ui/figures-table";
import { approvedShareOfDecisions } from "@convex/lib/approval";
import type { I765CategoryRow } from "@/lib/db/uscisQuarterly";
import { meetsFloor } from "@/lib/floors";
import { formatInt, formatShareOf } from "@/lib/format";
import { searchRows } from "@/lib/search/rowsHref";
import { I765_LINKS, i765CategoryCode, i765CategoryName } from "@/lib/uscisLoads";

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
      <FiguresTable
        label="I-765 by eligibility category"
        caption="Work permit applications by eligibility category: received, approved, denied, the share approved and waiting, from USCIS's quarterly file"
        noun="categories"
        nameLabel="Category"
        columns={[{ label: "Waiting" }, { label: "Received", fold: true }, { label: "Approved", fold: true }, { label: "Denied", fold: true }, { label: "Share approved" }]}
        rows={rows.map((r) => {
          const share = approvedOf(r);
          return {
            name: i765CategoryName(r.code, r.description),
            href: I765_LINKS[r.code],
            note: i765CategoryCode(r.code) || undefined,
            figures: [
              ...[r.pending, r.received, r.approved, r.denied].map((n) => [n, count(n)] as const),
              [share?.share ?? null, share?.words ?? "Not given"] as const,
            ],
          };
        })}
      />{" "}
      <p className="mt-3 max-w-3xl text-base leading-relaxed">A category can approve more than it received in the quarter, from cases filed earlier.</p>{" "}
      <p className="mt-3 max-w-3xl text-base leading-relaxed">
        <IntentLink href={searchRows("uscis-i765-categories", {})} className="link inline-flex min-h-11 items-center font-semibold">
          Every category and quarter in the search
        </IntentLink>
      </p>
    </>
  );
}
