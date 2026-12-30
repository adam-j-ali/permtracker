import { BarRows } from "@/components/data/BarRows";
import { keepWhole } from "@/components/ui/keep-whole";
import type { OutlookView } from "@/lib/monthAhead";

/** How many of everyone who filed one month are decided now, and how many by the months ahead, at USCIS's newest pace. */
export function MonthOutlook({ view, form, filed, as: Heading = "h4", className, lead = false }: { view: OutlookView; form: string; filed: string; as?: "h2" | "h3" | "h4"; className?: string; /** It's the page's answer, so the headline is the big one. */ lead?: boolean }) {
  return (
    <div className={className}>
      <Heading className="font-heading text-lg font-bold">{keepWhole(`When will the ${form}s ${view.kind ? `${view.kind} in` : "filed in"} ${filed} be decided?`)}</Heading>{" "}
      <p className={lead ? "mt-1 font-heading text-2xl font-bold sm:text-3xl" : "mt-1 text-lg leading-relaxed"}>{view.headline}</p>{" "}
      <BarRows
        label={`${form}s ${view.kind ?? "filed"} in ${filed} decided, of every 100: now, and by the months ahead`}
        max={100}
        rows={view.bars.map((b) => ({ key: b.key, label: b.when, value: b.share, text: b.text, tone: b.now ? ("green" as const) : ("blue" as const) }))}
        className="mt-3"
      />{" "}
      <p className="mt-3 text-sm leading-relaxed text-soft">{view.basis}</p>
    </div>
  );
}
