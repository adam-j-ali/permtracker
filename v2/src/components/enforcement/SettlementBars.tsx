import { BarRows, type BarRow } from "@/components/data/BarRows";
import { ListPages } from "@/components/ui/list-pages";
import { formatInt } from "@/lib/format";
import { shortDate } from "@convex/lib/months";
import { settlementMoney, shortName, type EnforcementAction, type EnforcementProgram } from "@/lib/enforcement/actions";

/**
 * Every settlement, largest first, by the money it moved (civil penalty plus back pay), coloured by the kind of
 * conduct and naming it under the company, so no key is needed. Hover or tap a row for the amounts.
 */

export const PROGRAM_LANES: readonly { program: EnforcementProgram; label: string; fill: string; tone: NonNullable<BarRow["tone"]> }[] = [
  { program: "PERM", label: "PERM recruitment", fill: "bg-chart-green", tone: "green" },
  { program: "H-1B", label: "H-1B-only job ads", fill: "bg-chart-blue", tone: "blue" },
  { program: "temporary visas", label: "Other visa-only ads", fill: "bg-chart-purple", tone: "purple" },
  { program: "H-2A", label: "H-2A job orders", fill: "bg-chart-orange", tone: "orange" },
];

const money = (n: number) => `$${formatInt(n)}`;

export function SettlementBars({ actions }: { actions: readonly EnforcementAction[] }) {
  const settled = actions.filter((a) => a.kind === "settlement").sort((a, b) => settlementMoney(b) - settlementMoney(a));
  if (!settled.length) return null;
  const total = settled.reduce((n, a) => n + settlementMoney(a), 0);
  const perm = settled.filter((a) => a.program === "PERM");
  const permMoney = perm.reduce((n, a) => n + settlementMoney(a), 0);
  const rows: BarRow[] = settled.map((a) => {
    const lane = PROGRAM_LANES.find((l) => l.program === a.program)!;
    return {
      key: a.id,
      label: shortName(a.company),
      sub: `${lane.label}, ${shortDate(a.date)}${a.bar?.months ? `, agreed to file no PERM for ${a.bar.months} months` : ""}`,
      value: settlementMoney(a),
      text: money(settlementMoney(a)),
      tone: lane.tone,
      tip: [
        a.company,
        shortDate(a.date),
        a.civilPenalty ? `Civil penalty ${money(a.civilPenalty)}` : null,
        a.backPay ? `${a.backPayIsFund ? "Fund" : "Back pay"} ${money(a.backPay)}` : null,
      ]
        .filter(Boolean)
        .join("\n"),
    };
  });
  return (
    <>
      {perm.length ? (
        <p className="mt-4 max-w-3xl text-lg font-semibold">
          {`${perm.length === 1 ? "The one PERM recruitment settlement comes" : `The ${formatInt(perm.length)} PERM recruitment settlements come`} to ${money(permMoney)} of ${money(total)} in all.`}
        </p>
      ) : null}{" "}
      <BarRows id="settlement-rows" className="mt-4" inline rows={rows} label={`${formatInt(settled.length)} settlements by money, largest first`} />{" "}
      <ListPages listId="settlement-rows" total={rows.length} perPage={rows.length} phonePerPage={6} paramKey="settlements" noun="settlements" />
    </>
  );
}
