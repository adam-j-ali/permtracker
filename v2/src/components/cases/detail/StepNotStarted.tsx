import Link from "next/link";

import { BoldPicture } from "@/components/ui/bold-picture";
import { buttonVariants } from "@/components/ui/button";
import { keepWhole } from "@/components/ui/keep-whole";
import type { BoldPictureName } from "@/lib/boldPictures";
import { cn } from "@/lib/utils";

/** A step's card with nothing typed on it yet: its picture, what goes there, and the one place to add it. */
export function StepNotStarted({ picture, words, href, action = "Add the dates" }: { picture: BoldPictureName; words: string; href: string; action?: string }) {
  return (
    <div className="flex flex-col items-start gap-4 p-4 sm:flex-row sm:items-center">
      <BoldPicture name={picture} framed className="w-24 shrink-0" />{" "}
      <div className="min-w-0">
        <p className="text-base">{keepWhole(words)}</p>{" "}
        {/* Above the card's own edit link, which covers the card. */}
        <Link href={href} className={cn(buttonVariants(), "relative z-20 mt-3 min-h-11")}>
          {action}
        </Link>
      </div>
    </div>
  );
}
