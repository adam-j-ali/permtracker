import { IntentLink } from "@/components/ui/intent-link";

import { buttonVariants } from "@/components/ui/button";
import { exampleCard, pictureAlt } from "@/lib/timelinePicture";
import { layoutPicture } from "@/lib/timelinePictureLayout";

import { TimelinePictureSvg } from "./TimelinePictureSvg";
import { SECTION_TITLE } from "@/lib/pageTitle";

/**
 * The way to the timeline picture from the pages people read while they wait (the receipt lookup, the I-485 and
 * I-765 pages, the timelines): the example picture, what it holds, and the picture maker on the account reader.
 * `note` adds a line for a page with a second way in (the timelines page's saved timeline).
 */
const EXAMPLE = exampleCard();
const LAYOUT = layoutPicture(EXAMPLE);
const ALT = pictureAlt(EXAMPLE);

export function TimelinePictureLink({ note, className }: { note?: string; className?: string }) {
  return (
    <section aria-labelledby="timeline-picture-h" className={`grid grid-cols-1 items-center gap-6 sm:grid-cols-[minmax(0,14rem)_1fr] [&>*]:min-w-0 ${className ?? ""}`}>
      <TimelinePictureSvg layout={LAYOUT} label={ALT} className="block h-auto w-full max-w-[14rem] border-2 border-border" />{" "}
      <div>
        <h2 id="timeline-picture-h" className={SECTION_TITLE}>
          Share your timeline as a picture
        </h2>{" "}
        <p className="mt-2 max-w-prose text-base leading-relaxed text-soft">
          One picture per form: the days in process, each update with what its code means, and the longest stretch
          with no visible movement. It never shows your receipt number or your name.
        </p>{" "}
        {note ? <p className="mt-2 max-w-prose text-base leading-relaxed text-soft">{note} </p> : null}{" "}
        <p className="mt-4">
          <IntentLink href="/uscis-account-reader#picture" className={buttonVariants({ variant: "outline" })}>
            Make my picture
          </IntentLink>
        </p>
      </div>
    </section>
  );
}
