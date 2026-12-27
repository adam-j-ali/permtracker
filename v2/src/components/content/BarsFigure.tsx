import { CheckIcon, EqualsIcon, XIcon } from "@phosphor-icons/react/ssr";

import { ArticleFigure } from "@/components/content/ArticleFigure";
import { BarRows, type BarRow } from "@/components/data/BarRows";
import { keepWhole } from "@/components/ui/keep-whole";
import { cn } from "@/lib/utils";

const VERDICTS = {
  no: { word: "No", Icon: XIcon, tint: "bg-foreground text-background" },
  yes: { word: "Yes", Icon: CheckIcon, tint: "bg-data-good text-primary-foreground" },
  partly: { word: "Partly", Icon: EqualsIcon, tint: "bg-chart-yellow text-black" },
} as const;

/**
 * An article's bars: what they measure, the bars on one scale, and one line on what was counted. Under a question,
 * `verdict` prints its answer first: yes, no or partly.
 */
export function BarsFigure({
  verdict,
  bars = [],
  label,
  counted,
  max,
}: {
  verdict?: keyof typeof VERDICTS;
  /** Lime for the people the question is about, blue for everyone they're compared with. */
  bars?: Pick<BarRow, "label" | "value" | "text" | "tone" | "sub">[];
  /** What the bars measure, above them and for the keyboard. */
  label: string;
  counted: string;
  /** The value that fills a bar: 100 for shares. The largest of them when it's left out. */
  max?: number;
}) {
  const answer = verdict ? VERDICTS[verdict] : null;
  return (
    <ArticleFigure note={counted} boxed>
      {answer ? (
        <span className={cn("mb-4 inline-flex items-center gap-2 px-3 py-1 font-heading text-xl font-bold", answer.tint)}>
          <answer.Icon weight="bold" className="size-5" aria-hidden="true" />
          {answer.word}
        </span>
      ) : null}{" "}
      <p className="text-base font-semibold">{keepWhole(label)}</p>{" "}
      <BarRows
        className="mt-3"
        label={label}
        max={max}
        rows={bars.map((b, i) => ({ key: String(i), tone: i === 0 && answer ? ("primary" as const) : ("blue" as const), ...b }))}
      />
    </ArticleFigure>
  );
}
