import type { Icon } from "@phosphor-icons/react";
import { ArrowUUpLeftIcon, CheckIcon, HourglassMediumIcon, InfoIcon, MinusIcon, XIcon } from "@phosphor-icons/react/ssr";
import type { ReactNode } from "react";

import { keepWhole } from "@/components/ui/keep-whole";
import type { CaseStatusTint } from "@/lib/statusTone";
import { cn } from "@/lib/utils";

/** The mark beside a figure's words, so its colour is never the only thing that says good, bad or waiting. */
export const TINT_ICON: Record<CaseStatusTint, Icon> = {
  good: CheckIcon,
  bad: XIcon,
  wait: HourglassMediumIcon,
  aside: InfoIcon,
  withdrawn: ArrowUUpLeftIcon,
  flat: MinusIcon,
};

/**
 * The frame every drawn figure in an article shares: what it shows, the drawing, and one line on where it's from. Its
 * words are real text, so the drawing is its own text alternative. `boxed` is for a chart; a figure made of its own
 * boxes takes no box around them. `data-drawn` is how scripts/audit_text_walls.mjs knows it as a picture.
 */
export function ArticleFigure({ title, note, boxed = false, children }: { title?: string; note?: ReactNode; boxed?: boolean; children: ReactNode }) {
  return (
    <figure data-drawn="" className={cn("not-prose prose-reset my-8 max-w-2xl", boxed && "border-2 border-border bg-card p-4 sm:p-6")}>
      {title ? <p className="mb-4 font-heading text-lg font-bold leading-snug">{keepWhole(title)}</p> : null}{" "}
      {children}{" "}
      {note ? <figcaption className="mt-3 text-sm leading-relaxed text-soft">{keepWhole(note)}</figcaption> : null}
    </figure>
  );
}
