import { FinePrint } from "@/components/data/FinePrint";
import { SplitBar } from "@/components/data/FigureVisual";
import { ColumnChart } from "@/components/numbers/ColumnChart";
import { KeepWhole, keepWhole } from "@/components/ui/keep-whole";
import type { BlockPremium as Split } from "@/lib/blockPremium";
import { formatInt, formatWholeShare } from "@/lib/format";
import { longDate, monthDay } from "@convex/lib/months";
import { SECTION_TITLE } from "@/lib/pageTitle";

const FILLS = { fast: "bg-chart-blue", late: "bg-chart-purple", other: "bg-chart-green" } as const;

/** A block's I-140s, the likely premium ones apart from the rest, and the approvals by week that show them (blockPremium.ts). */
export function BlockPremium({ block, split }: { block: string; split: Split }) {
  const { cases, fast, late, rest } = split;
  const decided = rest.n - rest.open;
  const parts = [
    { n: fast.n, tone: "info", mark: "bg-data-info", word: "Likely premium", note: `of ${formatInt(cases)}` },
    { n: decided, tone: "mixed", mark: "bg-chart-sage", word: "Other decisions", note: "approved, denied or withdrawn" },
    { n: rest.open, tone: "wait", mark: "bg-data-warn", word: "Still waiting", note: `${formatWholeShare(rest.open / rest.n)} of the rest` },
  ] as const;
  const key = [
    { fill: FILLS.fast, word: "By the 15th business day" },
    ...(late ? [{ fill: FILLS.late, word: "As the 45 business days ran out" }] : []),
    { fill: FILLS.other, word: "Any other time" },
  ];
  return (
    <section className="mt-10" aria-labelledby="premium-title">
      <h2 id="premium-title" className={SECTION_TITLE}>
        <KeepWhole>{`Which I-140s in ${block} were likely premium`}</KeepWhole>
      </h2>{" "}
      <p className="mt-3 max-w-2xl text-base leading-relaxed">
        <KeepWhole>
          {`About ${formatInt(fast.n)} of the ${formatInt(cases)} (${formatWholeShare(fast.n / cases)}). USCIS doesn't say who paid for premium, but that many were approved by ${longDate(fast.by)}, the last of its 15 business days.`}
        </KeepWhole>
      </p>{" "}
      <div className="mt-4 max-w-3xl border-2 border-border bg-card p-4 sm:p-5">
        <SplitBar
          className="h-6 max-w-none"
          parts={parts.map((p) => ({ value: p.n, tone: p.tone }))}
          label={`Of ${formatInt(cases)} I-140s, ${parts.map((p) => `${formatInt(p.n)} ${p.word.toLowerCase()}`).join(", ")}`}
        />{" "}
        <ul className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-3 [&>*]:min-w-0">
          {parts.map((p) => (
            <li key={p.word} className="flex items-start gap-2">
              <span aria-hidden="true" className={`mt-1.5 size-3 shrink-0 border border-foreground ${p.mark}`} />
              <span>
                <span className="block font-heading text-2xl font-bold leading-tight tabular-nums">{formatInt(p.n)}</span>{" "}
                <span className="block text-base font-bold">{p.word}</span>{" "}
                <span className="block text-sm text-muted-foreground">{p.note}</span>
              </span>{" "}
            </li>
          ))}
        </ul>
      </div>{" "}
      <h3 className="mt-6 font-heading text-xl font-bold">Approvals by week</h3>{" "}
      <ul className="m-0 mt-2 flex list-none flex-wrap gap-x-5 gap-y-1 p-0 text-sm" aria-label="Key">
        {key.map((k) => (
          <li key={k.word} className="inline-flex items-center gap-1.5">
            <span aria-hidden="true" className={`size-3 border border-foreground ${k.fill}`} /> {k.word}{" "}
          </li>
        ))}
      </ul>{" "}
      <ColumnChart
        className="mt-3 max-w-3xl"
        columns={split.weeks.map((w) => {
          const n = w.fast + w.late + w.other;
          return {
            key: w.to,
            value: n,
            partial: w.partial,
            label: `Week to ${longDate(w.to)}`,
            tip: `Week to ${longDate(w.to)}\n${formatInt(n)} approved`,
            parts: [
              { value: w.fast, fill: FILLS.fast, label: "By the 15th business day" },
              { value: w.late, fill: FILLS.late, label: "As the 45 business days ran out" },
              { value: w.other, fill: FILLS.other, label: "Any other time" },
            ],
          };
        })}
        label={`I-140s approved each week in ${block}`}
        first={monthDay(split.weeks[0]!.to) ?? ""}
        last={monthDay(split.weeks.at(-1)!.to) ?? ""}
        unit="I-140s"
        partialKey="This week, still filling"
      />{" "}
      {late ? (
        <p className="mt-4 max-w-2xl text-base leading-relaxed">
          <KeepWhole>
            {`Another ${formatInt(late.n)} were approved in the two weeks to ${longDate(late.by)}, as the 45 business days for a premium NIW or EB-1C ran out. Many of those are likely NIW or EB-1C.`}
          </KeepWhole>
        </p>
      ) : null}{" "}
      <FinePrint summary="How this is worked out" className="mt-3">
        <p>
          {"The days are counted from the block's last receipt day, and each approval takes the day on USCIS's own notice. It's an estimate for the block, never for one case. A request for evidence stops premium's clock, and an employer can add premium later, so some premium cases sit with the rest. Nothing in a receipt number says "}
          {keepWhole("EB-1")}
          {", "}
          {keepWhole("EB-2")}
          {" or "}
          {keepWhole("EB-3")}
          {", or whether a petition rests on "}
          {keepWhole("PERM")}
          {" or is a "}
          {keepWhole("NIW")}
          {": USCIS's status page names only the form."}
        </p>
      </FinePrint>
    </section>
  );
}
