import type { ReactNode } from "react";

import { ArticleFigure, TINT_ICON } from "@/components/content/ArticleFigure";
import { BoldPicture } from "@/components/ui/bold-picture";
import { keepWhole } from "@/components/ui/keep-whole";
import type { BoldPictureName } from "@/lib/boldPictures";
import { CASE_STATUS_FILL, type CaseStatusTint } from "@/lib/statusTone";
import { cn } from "@/lib/utils";

export interface ForkWay {
  /** The answer that takes the reader down this branch: "Yes", "Before 180 days". */
  when: string;
  /** What follows, in a few words. */
  then: ReactNode;
  /** One short line under it: the reason, the exception. */
  note?: ReactNode;
  /** What the branch means for the reader, as a case status would say it. */
  tint?: CaseStatusTint;
  picture?: BoldPictureName;
}

/**
 * How the branches stand, by how many there are: two side by side at every width, three in a column on a phone and side
 * by side from there, more in a column at every width, joined by one line down the left.
 */
const SHAPES = {
  pair: { list: "grid-cols-2", item: "pt-5", card: "flex-col", picture: "border-b-2", stem: "block", joint: "", trunk: "hidden" },
  three: {
    list: "grid-cols-1 sm:auto-cols-fr sm:grid-flow-col sm:grid-cols-none",
    item: "pl-7 pt-4 sm:pl-0 sm:pt-5",
    card: "sm:flex-col",
    picture: "max-sm:flex max-sm:w-24 max-sm:items-center max-sm:border-r-2 sm:border-b-2",
    stem: "hidden sm:block",
    joint: "hidden sm:block",
    trunk: "sm:hidden",
  },
  many: { list: "grid-cols-1", item: "pl-7 pt-4", card: "", picture: "flex w-24 items-center border-r-2 sm:w-32", stem: "hidden", joint: "hidden", trunk: "" },
} as const;

const shapeOf = (ways: number) => (ways <= 2 ? SHAPES.pair : ways === 3 ? SHAPES.three : SHAPES.many);

/** The lines that join a branch to the question: down from the middle where the branches stand side by side. */
function Joint({ first, last }: { first: boolean; last: boolean }) {
  return (
    <span aria-hidden="true" className="absolute inset-x-0 top-0 h-5">
      <span className={cn("absolute top-0 h-0.5 bg-foreground", first ? "left-1/2" : "-left-1.5", last ? "right-1/2" : "-right-1.5")} />
      <span className="absolute left-1/2 top-0 h-5 w-0.5 -translate-x-1/2 bg-foreground" />
    </span>
  );
}

/** A choice drawn as one: the question, then a branch for each answer with what follows from it. */
export function Fork({ ask, ways, title, note }: { ask: string; ways: readonly ForkWay[]; title?: string; note?: ReactNode }) {
  const shape = shapeOf(ways.length);
  return (
    <ArticleFigure title={title} note={note}>
      <p className="bg-foreground px-4 py-3 text-center font-heading text-lg font-bold leading-snug text-background">{keepWhole(ask)}</p>{" "}
      <span aria-hidden="true" className={cn("mx-auto h-4 w-0.5 bg-foreground", shape.stem)} />
      <ul aria-label={ask} className={cn("grid gap-x-3 [&>*]:min-w-0", shape.list)}>
        {ways.map((w, i) => {
          const Mark = w.tint ? TINT_ICON[w.tint] : null;
          const last = i === ways.length - 1;
          return (
            <li key={w.when} className={cn("relative flex", shape.item)}>
              <span className={shape.joint}>
                <Joint first={i === 0} last={last} />
              </span>{" "}
              <span aria-hidden="true" className={cn("absolute left-2.5 top-0 w-0.5 bg-foreground", last ? "h-9" : "h-full", shape.trunk)} />{" "}
              <span aria-hidden="true" className={cn("absolute left-2.5 top-9 h-0.5 w-[1.125rem] bg-foreground", shape.trunk)} />{" "}
              <div className={cn("flex w-full border-2 border-foreground bg-card", shape.card)}>
                {w.picture ? (
                  <BoldPicture name={w.picture} flat className={cn("shrink-0 border-foreground p-2", shape.picture)} />
                ) : null}{" "}
                <div className="flex min-w-0 flex-1 flex-col">
                  <p className={cn("flex items-start gap-1.5 border-b-2 border-foreground px-3 py-2 text-base font-bold leading-snug", w.tint ? CASE_STATUS_FILL[w.tint] : "bg-muted")}>
                    {Mark ? <Mark aria-hidden="true" weight="bold" className="mt-0.5 size-4 shrink-0" /> : null}
                    <span className="min-w-0">{keepWhole(w.when)}</span>
                  </p>{" "}
                  <div className="px-3 py-3">
                    <p className="text-base font-semibold leading-snug">{keepWhole(w.then)}</p>{" "}
                    {w.note ? <p className="mt-1.5 text-sm leading-snug text-soft">{keepWhole(w.note)}</p> : null}
                  </div>
                </div>
              </div>{" "}
            </li>
          );
        })}
      </ul>
    </ArticleFigure>
  );
}
