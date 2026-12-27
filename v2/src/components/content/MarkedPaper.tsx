import { ArrowLeftIcon } from "@phosphor-icons/react/ssr";
import { Fragment, type ReactNode } from "react";

import { ArticleFigure } from "@/components/content/ArticleFigure";
import { keepWhole } from "@/components/ui/keep-whole";
import { cn } from "@/lib/utils";

export interface PaperBox {
  /** The box's own printed name. */
  name: string;
  /** What an example has in it. */
  value: string;
  /** The box the article is about, with what it is in a few words. */
  mark?: string;
  /** A box as wide as the page. */
  wide?: boolean;
}

/** Part of a form or a notice, drawn with its own box names and an example in each, and the box to find marked. */
export function MarkedPaper({ paper, boxes, title, note }: { /** The form's own name, printed across its top. */ paper: string; boxes: readonly PaperBox[]; title?: string; note?: ReactNode }) {
  return (
    <ArticleFigure title={title} note={note}>
      <div className="border-2 border-foreground bg-card shadow-hard-sm">
        <p className="border-b-2 border-foreground bg-muted px-3 py-2 text-sm font-bold sm:px-4">{keepWhole(paper)}</p>{" "}
        <dl className="grid grid-cols-2 gap-px bg-border [&>*]:min-w-0">
          {boxes.map((b) => (
            <Fragment key={b.name}>
              <div className={cn("px-3 py-2.5 sm:px-4", b.wide && "col-span-2", b.mark ? "bg-chart-yellow text-black outline-4 -outline-offset-4 outline-solid outline-foreground" : "bg-card")}>
                <dt className={cn("text-sm leading-snug", b.mark ? "font-semibold" : "text-soft")}>{keepWhole(b.name)}</dt>{" "}
                <dd className="mt-0.5 font-mono text-base font-bold leading-snug [overflow-wrap:anywhere]">
                  {keepWhole(b.value)}
                  {b.mark ? (
                    <span className="mt-1 flex items-start gap-1.5 font-sans text-sm font-bold">
                      <ArrowLeftIcon aria-hidden="true" weight="bold" className="mt-0.5 size-4 shrink-0" />
                      <span>{keepWhole(b.mark)}</span>
                    </span>
                  ) : null}
                </dd>
              </div>{" "}
            </Fragment>
          ))}
        </dl>
      </div>
    </ArticleFigure>
  );
}
