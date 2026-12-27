import type { ReactNode } from "react";

import { BoldPicture } from "@/components/ui/bold-picture";
import type { BoldPictureName } from "@/lib/boldPictures";
import { SECTION_TITLE } from "@/lib/pageTitle";

/**
 * What takes a signed-in page's place when it has nothing to draw: a title, one sentence and the ways on, under a picture.
 * Cases, the calendar and the timeline all use it, so an empty page looks like the same app on each.
 */
export function EmptyScreen({ picture, title, line, children, testId }: { /** Left out where filters matched nothing: a result carries no picture. */ picture?: BoldPictureName; title: string; line: ReactNode; /** The buttons, the main one first. */ children: ReactNode; testId?: string }) {
  return (
    <div data-testid={testId} className="flex flex-1 flex-col items-center justify-center border-2 border-border bg-tint px-5 py-12 text-center shadow-hard sm:px-6 sm:py-16">
      {picture ? <BoldPicture name={picture} framed className="mb-4 w-40" /> : null}{" "}
      <h2 className={`mb-2 ${SECTION_TITLE}`}>{title}</h2>{" "}
      <p className="mb-6 max-w-md text-muted-foreground">{line}</p>{" "}
      {/* Full width and stacked on a phone, one row from sm up. */}
      <div className="flex w-full flex-col gap-3 sm:w-auto sm:flex-row sm:flex-wrap sm:justify-center [&>*]:min-h-11">{children}</div>
    </div>
  );
}
