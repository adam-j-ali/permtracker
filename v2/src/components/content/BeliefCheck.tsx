import { CheckIcon, EqualsIcon, XIcon } from "@phosphor-icons/react/ssr";

import { BarRows, type BarRow } from "@/components/data/BarRows";
import { keepWhole } from "@/components/ui/keep-whole";
import { cn } from "@/lib/utils";

const VERDICTS = {
  no: { word: "No", Icon: XIcon, tint: "bg-foreground text-background" },
  yes: { word: "Yes", Icon: CheckIcon, tint: "bg-data-good text-primary-foreground" },
  partly: { word: "Partly", Icon: EqualsIcon, tint: "bg-chart-yellow text-black" },
} as const;

/**
 * The answer under an article's question: yes, no or partly, the bars that settle it, and one line on what was counted.
 * The bars share one scale, so the first figure reads against the second.
 */
export function BeliefCheck({
  verdict,
  bars = [],
  label,
  counted,
}: {
  verdict: keyof typeof VERDICTS;
  /** Lime for the people the question is about, blue for everyone they're compared with. */
  bars?: Pick<BarRow, "label" | "value" | "text" | "tone" | "sub">[];
  /** What the bars measure, above them and for the keyboard. */
  label: string;
  counted: string;
}) {
  const { word, Icon, tint } = VERDICTS[verdict];
  return (
    <figure className="not-prose prose-reset my-6 max-w-2xl border-2 border-border bg-card p-5 sm:p-6" data-belief={verdict}>
      <span className={cn("inline-flex items-center gap-2 px-3 py-1 font-heading text-xl font-bold", tint)}>
        <Icon weight="bold" className="size-5" aria-hidden="true" />
        {word}
      </span>{" "}
      <p className="!mt-4 text-base font-semibold">{keepWhole(label)}</p>{" "}
      <BarRows className="mt-3" label={label} rows={bars.map((b, i) => ({ key: String(i), tone: i === 0 ? ("primary" as const) : ("blue" as const), ...b }))} />{" "}
      <figcaption className="mt-4 text-sm leading-relaxed text-soft">{keepWhole(counted)}</figcaption>
    </figure>
  );
}
