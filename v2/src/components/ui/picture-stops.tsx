import { ArrowRightIcon } from "@phosphor-icons/react/ssr";
import type { ReactNode } from "react";

import { BoldPicture } from "@/components/ui/bold-picture";
import { keepWhole } from "@/components/ui/keep-whole";
import type { BoldPictureName } from "@/lib/boldPictures";
import { cn } from "@/lib/utils";

export interface PictureStop {
  picture: BoldPictureName;
  words: string;
  /** One short line under the words: who does it, what has to hold, or a live figure. */
  note?: ReactNode;
}

/** How a list of stops stands, by how many there are. `line` joins the pictures down a column, `arrow` across a row. */
const SHAPES = {
  /** Up to three with short notes: in a row at every width. */
  row: {
    list: "auto-cols-fr grid-flow-col gap-2 min-[375px]:gap-5 sm:gap-10",
    item: "",
    picture: "",
    text: "mt-2",
    words: "text-sm",
    line: null,
    arrow: "-left-[1.125rem] top-8 size-4 min-[375px]:block sm:-left-8 sm:top-12 sm:size-6",
  },
  /** Four, or fewer with a longer note: down a phone, in a row from there. */
  fold: {
    list: "grid-cols-1 sm:auto-cols-fr sm:grid-flow-col sm:grid-cols-none sm:gap-7",
    item: "max-sm:flex max-sm:gap-4 max-sm:pb-5 max-sm:last:pb-0",
    picture: "max-sm:relative max-sm:w-24 max-sm:shrink-0 max-sm:self-start",
    text: "max-sm:min-w-0 max-sm:self-center sm:mt-2",
    words: "text-base sm:text-sm",
    line: "sm:hidden",
    arrow: "sm:-left-6 sm:top-9 sm:block sm:size-5",
  },
  /** More: down the page at every width, or in two columns where the order means nothing. */
  down: {
    list: "grid-cols-1",
    item: "flex gap-4 pb-5 last:pb-0",
    picture: "relative w-24 shrink-0 self-start",
    text: "min-w-0 self-center",
    words: "text-base",
    line: "",
    arrow: null,
  },
} as const;

/** About how many characters of a note fit across a phone, shared by the pictures in the row, and the lines one may take. */
const PHONE_CHARACTERS = 45;
const NOTE_LINES = 4;

/** A note a caller built has no length to read here, so it counts as a long one. */
const lengthOf = (note: ReactNode) => (typeof note === "string" ? note.length : note ? PHONE_CHARACTERS * NOTE_LINES : 0);

function shapeOf(stops: readonly PictureStop[]) {
  if (stops.length > 4) return SHAPES.down;
  const longest = Math.max(0, ...stops.map((s) => lengthOf(s.note)));
  return stops.length <= 3 && longest * stops.length <= PHONE_CHARACTERS * NOTE_LINES ? SHAPES.row : SHAPES.fold;
}

/** Flat pictures beside their words: steps joined in order, or with `loose` a few things in no order. */
export function PictureStops({ stops, label, loose = false, className }: { stops: readonly PictureStop[]; label?: string; loose?: boolean; className?: string }) {
  const shape = shapeOf(stops);
  const List = loose ? "ul" : "ol";
  return (
    <List aria-label={label} className={cn("grid max-w-2xl", shape.list, loose && shape === SHAPES.down && "sm:grid-cols-2 sm:gap-x-8", className)}>
      {stops.map((s, i) => (
        <li key={s.words} className={cn("relative min-w-0", shape.item)}>
          {/* Behind both pictures it joins. */}
          {!loose && shape.line !== null && i < stops.length - 1 ? <span aria-hidden="true" className={cn("absolute inset-y-0 left-12 w-0.5 bg-foreground", shape.line)} /> : null}
          <BoldPicture name={s.picture} framed flat className={shape.picture} />{" "}
          {/* In the gap, so every picture is one size and a word keeps the whole width under its own. */}
          {!loose && shape.arrow && i > 0 ? <ArrowRightIcon weight="bold" aria-hidden="true" className={cn("absolute hidden", shape.arrow)} /> : null}{" "}
          <span className={cn("block", shape.text)}>
            <span className={cn("block font-bold leading-snug", shape.words)}>{keepWhole(s.words)}</span>{" "}
            {s.note ? <span className="mt-0.5 block text-sm leading-snug text-soft [&_a]:inline-flex [&_a]:min-h-11 [&_a]:items-center">{keepWhole(s.note)}</span> : null}
          </span>{" "}
        </li>
      ))}
    </List>
  );
}
