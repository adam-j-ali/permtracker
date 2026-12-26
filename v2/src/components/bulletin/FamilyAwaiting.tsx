import { StackedBar } from "@/components/data/BarRows";
import { UscisQuarterlySource } from "@/components/uscis/UscisQuarterlySource";
import { countryBar } from "@/components/data/countryBar";
import { FinePrint } from "@/components/data/FinePrint";
import { ColumnChart } from "@/components/numbers/ColumnChart";
import { KeepWhole } from "@/components/ui/keep-whole";
import { PhoneFold } from "@/components/ui/phone-fold";
import { searchOn } from "@/lib/search/switch";
import { searchRows } from "@/lib/search/rowsHref";
import type { FamilyAwaitingVisa } from "@/lib/db/uscisQuarterly";
import { formatAsOf } from "@/lib/dolFormat";
import { formatInt } from "@/lib/format";
import { monthLabel } from "@/lib/uscisQuarterlyShape";
import { SECTION_TITLE } from "@/lib/pageTitle";

const month = (asOf: string) => monthLabel(asOf.slice(0, 7));

/**
 * Approved family petitions (I-130) whose relative is still waiting for a visa number, by category and country of
 * birth, and the count at each quarter's end. USCIS's own count; the caller passes its category names.
 */
export function FamilyAwaiting({ data, names }: { data: FamilyAwaitingVisa; names: Readonly<Record<string, { label: string; who: string }>> }) {
  const at = (country: string, category: string) => data.cells.find((c) => c.country === country && c.category === category)?.count ?? 0;
  const total = at("TOTAL", "TOTAL");
  const categories = Object.keys(names).filter((c) => at("TOTAL", c) > 0);
  const largest = [...categories].sort((a, b) => at("TOTAL", b) - at("TOTAL", a))[0];
  const totals = data.history.filter((h) => h.category === "TOTAL");
  const before = totals[totals.length - 2];
  if (!largest || total === 0) return null;
  const change = before ? total - before.count : 0;
  return (
    <section id="waiting" className="mt-12 scroll-mt-24" aria-labelledby="waiting-h">
      <h2 id="waiting-h" className={SECTION_TITLE}>
        How many approved family petitions are waiting
      </h2>{" "}
      <p className="mt-3 max-w-3xl text-base leading-relaxed text-soft" data-answer="">
        <KeepWhole>
          {`${formatInt(total)} approved I-130s were waiting for a visa number on ${formatAsOf(data.asOf)}, by USCIS's count. ${formatInt(at("TOTAL", largest))} of them are ${names[largest]!.label}, ${names[largest]!.who}.${
            before && change !== 0
              ? ` That's ${formatInt(Math.abs(change))} ${change < 0 ? "fewer" : "more"} than three months before. The count falls when a cutoff moves forward, because a petition whose date is reached stops waiting.`
              : ""
          }`}
        </KeepWhole>
      </p>
      {totals.length > 1 ? (
        <div className="mt-6">
          <h3 className="text-lg font-bold">Every category together, each quarter</h3>{" "}
          <ColumnChart
            columns={totals.map((h, i) => ({
              key: h.asOf,
              value: h.count,
              label: month(h.asOf),
              tip: `${month(h.asOf)}\n${formatInt(h.count)} waiting`,
              now: i === totals.length - 1,
              href: searchOn() ? searchRows("uscis-family-awaiting", { quarter_end: h.asOf.slice(0, 7) }) : undefined,
            }))}
            tone="blue"
            label={`Approved family petitions waiting for a visa number, ${month(totals[0]!.asOf)} to ${month(data.asOf)}`}
            first={month(totals[0]!.asOf)}
            last={month(data.asOf)}
            unit="petitions waiting"
            className="mt-4"
          />{" "}
        </div>
      ) : null}
      <PhoneFold
        anchored
        row
        className="mt-8"
        title={
          <hgroup className="min-w-0 flex-1">
            <h3 className="text-lg font-bold">By category and country of birth, {month(data.asOf)}</h3>{" "}
            <p className="text-base leading-snug text-soft sm:hidden">
              {categories.map((c) => `${names[c]!.label} ${formatInt(at("TOTAL", c))}`).join(", ")}
            </p>
          </hgroup>
        }
      >
      <div className="mt-4 grid grid-cols-1 gap-x-10 gap-y-7 sm:grid-cols-2 lg:grid-cols-3">
        {categories.map((c) => (
          <div key={c}>
            <div className="flex items-baseline justify-between gap-4">
              <p className="text-base">
                <span className="font-semibold">{names[c]!.label}</span>{" "}
                <span className="block text-sm text-muted-foreground">{names[c]!.who}</span>
              </p>{" "}
              <p className="font-mono text-base font-bold tabular-nums">{formatInt(at("TOTAL", c))}</p>
            </div>
            <StackedBar {...countryBar((k) => at(k, c))} total={at("TOTAL", c)} label={`${names[c]!.label} by country of birth`} className="mt-1.5" />{" "}
          </div>
        ))}
      </div>{" "}
      </PhoneFold>{" "}
      <FinePrint summary="What this count leaves out, and its source" className="mt-5">
        <p>
          <KeepWhole>
            {"USCIS counts the relative each petition is for. A spouse or child who would come along isn't counted, though each will need a visa number too. One person can appear twice when two relatives filed for them, and people who have since become permanent residents or citizens are left out. Waiting is judged against the final action dates of the quarter's last month."}
          </KeepWhole>
        </p>{" "}
        <p>
          Source: <UscisQuarterlySource asOf={data.asOf} />.
        </p>
      </FinePrint>
    </section>
  );
}
