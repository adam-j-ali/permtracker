import type { BoldPictureName } from "@/lib/boldPictures";
import { cn } from "@/lib/utils";

import { BoldPicture } from "./bold-picture";

/**
 * A page's own picture, at the top right of its opening. It floats, so the title and the first line run beside it and
 * then under it, and a phone's first screen says what the page is about before a word is read. It goes right before the
 * page's H1, inside whatever holds the two (never a flex or grid row); what follows the opening starts below it
 * (globals.css, `data-page-picture`). On a phone it's 80px wide: at 96 a long title ran to four short lines beside it.
 */
export function PagePicture({ name, className }: { name: BoldPictureName; className?: string }) {
  return (
    <span className={cn("float-right mb-2 ml-3 block w-20 max-[359px]:w-16 sm:ml-8 sm:w-40 lg:w-44 short:w-24", className)} data-page-picture="">
      <BoldPicture name={name} framed eager />
    </span>
  );
}

/** A smaller one at the top right of a card, right before its heading: the card's lines run beside it, then under it. */
export function CardPicture({ name, className }: { name: BoldPictureName; className?: string }) {
  return (
    <span className={cn("float-right mb-2 ml-3 block w-20 max-[359px]:w-16 sm:ml-6 sm:w-28", className)} data-card-picture="">
      <BoldPicture name={name} framed />
    </span>
  );
}
