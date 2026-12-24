import { TrendChip } from "@/components/data/FigureRow";
import { Spark } from "@/components/data/FigureVisual";
import type { FigureTrend } from "@/components/data/FigureRow";
import { BoldPicture } from "@/components/ui/bold-picture";
import { KeepWhole } from "@/components/ui/keep-whole";
import { sparkInk } from "@/lib/figureTrend";
import { FORM_FACES } from "@/lib/uscisFormFaces";

/** One wait drawn on the card's scale: from `from` (0 for "within") to `to` months. */
export interface AnswerBar {
  label: string;
  text: string;
  from: number;
  to: number;
  tone: "now" | "posted";
}

const FILL = { now: "bg-data-info", posted: "bg-data-warn" } as const;

/**
 * What a USCIS form page is opened for, as a picture: the form in the words people use for it, its wait in large type,
 * and that wait beside the longer one USCIS posts, both on one scale. Everything here comes from the page's own reads.
 */
export function FormAnswer({
  form,
  value,
  unit,
  says,
  when,
  bars = [],
  trend,
  line,
}: {
  form: string;
  value: string;
  /** "months", set smaller beside the figure; none for a count. */
  unit?: string;
  /** What the figure means, a few plain words. */
  says: string;
  /** Its dates and whose it is. */
  when: string;
  bars?: readonly AnswerBar[];
  trend?: FigureTrend;
  /** The figure over the quarters held, oldest first, each with what it reads out. */
  line?: { values: readonly number[]; tips: readonly string[]; label: string };
}) {
  const face = FORM_FACES[form];
  const longest = Math.max(0, ...bars.map((b) => b.to));
  return (
    <div className="object p-4 sm:p-5" data-form-answer="">
      <div className="flex items-start gap-4">
        {face ? <BoldPicture name={face.picture} framed className="w-24 shrink-0 max-[359px]:hidden sm:w-36" /> : null}{" "}
        <div className="min-w-0 flex-1">
          {face ? (
            <p className="text-base font-semibold leading-snug">
              <KeepWhole>{face.called}</KeepWhole>
            </p>
          ) : null}{" "}
          <p className="mt-2 font-mono text-4xl font-bold leading-none tabular-nums sm:text-5xl">
            {value}
            {unit ? <span className="font-sans text-lg font-bold tracking-normal sm:text-xl">{` ${unit}`}</span> : null}
          </p>{" "}
          <p className="mt-2 text-base leading-snug">
            <KeepWhole>{says}</KeepWhole>
          </p>
        </div>
      </div>{" "}
      {bars.length > 1 && longest > 0 ? (
        <ul className="mt-4 space-y-3">
          {bars.map((b) => (
            <li key={b.label}>
              <div className="flex flex-wrap items-baseline justify-between gap-x-3 text-base">
                <span>
                  <KeepWhole>{b.label}</KeepWhole>
                </span>{" "}
                <span className="font-bold tabular-nums">{b.text}</span>
              </div>{" "}
              <div className="mt-1 h-4 border-2 border-border bg-tint" aria-hidden="true">
                <div className={`h-full min-w-1 ${FILL[b.tone]}`} style={{ marginLeft: `${(b.from / longest) * 100}%`, width: `${((b.to - b.from) / longest) * 100}%` }} />
              </div>
            </li>
          ))}
        </ul>
      ) : null}{" "}
      <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2">
        {line && line.values.length > 2 ? <Spark values={line.values} tips={line.tips} label={line.label} className={sparkInk(trend?.tone)} /> : null}{" "}
        {trend ? <TrendChip trend={trend} /> : null}
      </div>{" "}
      <p className="mt-2 text-sm text-soft">
        <KeepWhole>{when}</KeepWhole>
      </p>
    </div>
  );
}
