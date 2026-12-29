import { FoldedFigures } from "@/components/ui/phone-table";
import { KeepWhole } from "@/components/ui/keep-whole";
import { PagedTable } from "@/components/ui/paged-table";
import { andList } from "@/lib/describe";
import { SECTION_TITLE } from "@/lib/pageTitle";
import { accountCode } from "@/lib/uscis/accountCodes";
import { NEXT_CODES_AS_OF, NEXT_CODE_ROWS } from "@/lib/uscis/nextCodes";
import { formatInt } from "@convex/lib/format";

const HEAD = "py-2 pr-4 font-semibold";

/** What usually came after each code, in one table: the count NextCodeLine draws for one code, for all of them. */
export function NextCodesTable() {
  const rows = NEXT_CODE_ROWS;
  return (
    <section id="next-codes" className="mt-12 max-w-4xl scroll-mt-28" aria-labelledby="next-codes-h">
      <h2 id="next-codes-h" className={SECTION_TITLE}>
        What usually comes after each code
      </h2>{" "}
      <p className="mt-2 max-w-2xl text-base leading-relaxed text-soft">
        {`Our own count of updates people shared, ${NEXT_CODES_AS_OF}, each person once per code. It isn't from USCIS, and it doesn't predict your case. People share most when they're approved, so H008 shows more often than it really comes.`}
      </p>{" "}
      <PagedTable
        label="What usually comes after each code"
        className="mt-5"
        tableClassName="w-full border-collapse text-left text-base"
        headClassName="border-b-2 border-foreground"
        noun="codes"
        columns={[
          { label: "Code", className: HEAD, keys: rows.map((r) => r.code) },
          { label: "Form", className: HEAD, keys: rows.map((r) => r.form), fold: true },
          { label: "People", className: `${HEAD} text-right`, keys: rows.map((r) => r.people), descending: true },
          { label: "What came next", className: HEAD, keys: rows.map((r) => r.lead) },
        ]}
        rows={rows.map((r) => (
          <tr key={`${r.form}-${r.code}`} className="border-b border-border align-top">
            <td className="py-2 pr-4">
              <span className="font-mono font-semibold">{r.code}</span>{" "}
              <span className="block text-sm text-soft">{accountCode(r.code)?.short}</span>{" "}
              <FoldedFigures wrap items={[{ key: "form", label: "Form", value: r.form }]} />
            </td>
            <td className="py-2 pr-4 max-sm:hidden">
              <KeepWhole>{r.form}</KeepWhole>{" "}
            </td>
            <td className="py-2 pr-4 text-right font-mono tabular-nums">{formatInt(r.people)}{" "}</td>
            <td className="py-2 pr-4">
              <span className="font-semibold">{r.lead}</span>{" "}
              <span className="block text-sm text-soft">{`${andList(r.rows.map((n) => `${n.label} ${formatInt(n.people)}`))}`}</span>{" "}
            </td>
          </tr>
        ))}
      />
    </section>
  );
}
