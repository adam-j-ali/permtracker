import { PagedTable } from "@/components/ui/paged-table";
import { getI485Offices } from "@/lib/db/uscisQuarterly";
import { rankByBacklog, type RankedOffice } from "@/lib/fieldOfficeRanking";
import { formatInt } from "@/lib/format";
import { quarterMonths } from "@/lib/uscisQuarterlyShape";
import { KeepWhole, keepWhole } from "@/components/ui/keep-whole";

/**
 * The fastest-office guide's figures, each read from the quarter the I-485 by field office page shows, so the guide
 * types none.
 *
 *   <FieldOfficeRankingNow part="smallest" />
 */
export type RankingPart = "quarter" | "national" | "nbc" | "smallest" | "largest" | "biggest";

const CELL = "border border-border px-4 py-2";

/** `values`: one raw row a shown row, so a ranking sorts by its columns; left out, the table is read as listed. */
function Table({ head, rows, values }: { head: string[]; rows: string[][]; values?: (string | number | null)[][] }) {
  return (
    <PagedTable
      label="Table"
      className="my-6"
      boxClassName="overscroll-x-none"
      tableClassName="w-full border border-border text-sm"
      headClassName="bg-muted"
      noun="offices"
      unpaged
      columns={head.map((h, i) => ({
        label: h,
        className: `${CELL} text-left font-heading font-bold`,
        keys: values?.map((r) => r[i] ?? null),
        descending: i > 0,
      }))}
      rows={rows.map((r) => (
        <tr key={r[0]}>
          {r.map((v, i) => (
            <td key={head[i]} className={CELL}>
              {v}{" "}
            </td>
          ))}
        </tr>
      ))}
    />
  );
}

const P = "my-4 leading-relaxed";
const n = (v: number | null | undefined) => (typeof v === "number" ? formatInt(v) : "Withheld");
const ratio = (x: RankedOffice) => x.quarters.toFixed(1);
const rankingRows = (list: RankedOffice[]) =>
  list.map((x) => [x.name, n(x.row.empReceived), n(x.row.empApproved), n(x.row.empPending), ratio(x)]);
const rankingValues = (list: RankedOffice[]) => list.map((x) => [x.name, x.row.empReceived, x.row.empApproved, x.row.empPending, x.quarters]);
const RANK_HEAD = ["Office", "Received", "Approved", "Pending", "Quarters of backlog"];
const list = (names: string[]) => new Intl.ListFormat("en-US").format(names);

export async function FieldOfficeRankingNow({ part }: { part: RankingPart }) {
  const data = await getI485Offices();
  if (!data?.total) return <p className={P}>USCIS&apos;s quarterly file couldn&apos;t be read just now.</p>;
  const months = quarterMonths(data.fy, data.quarter);
  const ranked = rankByBacklog(data.offices);
  const t = data.total;

  if (part === "quarter") {
    return (
      <p className={P}>
        The ranking below is one quarter, {months}, from USCIS&apos;s quarterly count for FY{data.fy} Q{data.quarter}.
        It moves when USCIS posts the next one.
      </p>
    );
  }
  if (part === "nbc") {
    const nbc = data.offices.find((o) => o.code === "NBC");
    return (
      <p className={P}>
        The National Benefits Center is left out too. It decides some cases and transfers the rest to field offices
        {nbc ? `, and the file shows it with ${n(nbc.empApproved)} approvals and ${n(nbc.empPending)} pending` : ""}. So its ratio says
        nothing about waiting.
      </p>
    );
  }
  if (part === "national") {
    return (
      <Table
        head={[`Employment-based I-485, ${months}`, "Count"]}
        rows={[
          ["Received", n(t.empReceived)],
          ["Approved", n(t.empApproved)],
          ["Denied", n(t.empDenied)],
          ["Pending at the quarter's end", n(t.empPending)],
        ]}
      />
    );
  }
  if (part === "smallest") {
    const top = ranked.slice(0, 11);
    const [a, b] = top;
    const busy = top.filter((x) => (x.row.empApproved ?? 0) >= 1000);
    const allClearedMore = busy.every((x) => (x.row.empApproved ?? 0) > (x.row.empReceived ?? 0));
    return (
      <>
        {a && b ? (
          <p className={P}>
            {a.name} and {b.name} held the smallest backlog per decision,{" "}
            {ratio(a) === ratio(b) ? `${ratio(a)} quarters each` : `${ratio(a)} and ${ratio(b)} quarters`} at the pace they showed from{" "}
            {months}.
          </p>
        ) : null}{" "}
        <Table head={RANK_HEAD} rows={rankingRows(top)} values={rankingValues(top)} />{" "}
        {busy.length > 0 ? (
          <p className={P}>
            {list(busy.map((x) => x.name))} {busy.length === 1 ? "is the one" : "are the ones"} on this list with 1,000 or more
            approvals in the quarter{keepWhole(allClearedMore ? `, and ${busy.length === 1 ? "it" : "each"} approved more employment-based I-485s than it received` : "")}.
          </p>
        ) : null}
      </>
    );
  }
  if (part === "largest") {
    const top = ranked.slice(-8).reverse();
    const [a, b, c] = top;
    return (
      <>
        {a && b && c ? (
          <p className={P}>
            {a.name} held the largest backlog per decision, {ratio(a)} quarters at the pace it showed that quarter, followed by{" "}
            {b.name} and {c.name}.
          </p>
        ) : null}{" "}
        <Table head={RANK_HEAD} rows={rankingRows(top)} values={rankingValues(top)} />{" "}
        {a ? (
          <p className={P}>
            A ratio of {ratio(a)} says that in this one quarter {a.name} approved {n(a.row.empApproved)} and denied{" "}
            {n(a.row.empDenied)}<KeepWhole>{" employment-based I-485s while holding "}</KeepWhole>{n(a.row.empPending)}, and received {n(a.row.empReceived)}{" "}
            more. It doesn&apos;t predict a {ratio(a)}-quarter wait.
          </p>
        ) : null}
      </>
    );
  }
  const byCount = data.offices.filter((o) => o.empPending !== null).sort((x, y) => (y.empPending ?? 0) - (x.empPending ?? 0));
  const first = byCount[0];
  const field = byCount.find((o) => o.state !== "Service Center");
  const label = (o: (typeof byCount)[number]) => (o.state === "Service Center" ? `${o.office} (${o.code})` : o.office);
  return (
    <>
      {first && field ? (
        <p className={P}>
          {label(first)}<KeepWhole>{" holds the most pending employment-based I-485s, "}</KeepWhole>{n(first.empPending)} at the end of {months}
          {first.code === field.code ? "." : `, and ${field.office} has the largest field office queue at ${n(field.empPending)}.`}
        </p>
      ) : null}{" "}
      <Table head={["Office", `Pending, end of ${months}`]} rows={byCount.slice(0, 8).map((o) => [label(o), n(o.empPending)])} />
    </>
  );
}
