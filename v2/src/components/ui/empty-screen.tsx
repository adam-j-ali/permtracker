import type { ReactNode } from "react";

import { BoldPicture } from "@/components/ui/bold-picture";
import type { BoldPictureName } from "@/lib/boldPictures";
import { SECTION_TITLE } from "@/lib/pageTitle";
import { cn } from "@/lib/utils";

/**
 * What takes a signed-in page's place when it has nothing to draw: a title, one sentence and the ways on, under a picture.
 * Cases, the calendar, the timeline, the dashboard and the bell's page all use it, so an empty page looks like the same
 * app on each. With a `preview`, a drawn picture of what the page will hold sits beside the words (under them on a phone).
 */
export function EmptyScreen({ picture, preview, inset = false, title, line, children, testId }: { /** Left out where filters matched nothing: a result carries no picture. */ picture?: BoldPictureName; preview?: ReactNode; /** It sits inside another card, so it draws no box of its own and gives the preview the card's width. */ inset?: boolean; title: string; line: ReactNode; /** The buttons, the main one first. */ children: ReactNode; testId?: string }) {
  const words = (
    <div className={cn("flex min-w-0 flex-col items-center text-center", preview && "lg:items-start lg:text-left")}>
      {picture ? <BoldPicture name={picture} framed className="mb-4 w-40" /> : null}{" "}
      <h2 className={`mb-2 ${SECTION_TITLE}`}>{title}</h2>{" "}
      <p className="mb-6 max-w-md text-muted-foreground">{line}</p>{" "}
      {/* Full width and stacked on a phone, one row from sm up. */}
      <div className={cn("flex w-full flex-col gap-3 sm:w-auto sm:flex-row sm:flex-wrap sm:justify-center [&>*]:min-h-11", preview && "lg:justify-start")}>{children}</div>
    </div>
  );
  return (
    <div
      data-testid={testId}
      className={cn(
        "flex-1 bg-tint",
        inset ? "px-2 py-6 sm:px-6 sm:py-10" : "border-2 border-border px-4 py-10 shadow-hard sm:px-6 sm:py-14",
        preview ? "grid grid-cols-1 content-center items-center gap-10 lg:grid-cols-2 lg:px-10" : "flex flex-col items-center justify-center",
      )}
    >
      {words}{" "}
      {preview ? <div className="mx-auto w-full max-w-md min-w-0">{preview}</div> : null}
    </div>
  );
}
