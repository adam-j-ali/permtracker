import type { CSSProperties } from "react";

import { BOLD_PICTURES, type BoldPictureName } from "@/lib/boldPictures";
import { cn } from "@/lib/utils";

/** A picture's own ground, light and dark, for the panel it fills (`bg-(--ground) dark:bg-(--ground-dark)`). */
export function pictureGround(name: BoldPictureName): CSSProperties {
  const [light, dark] = BOLD_PICTURES[name].ground;
  return { "--ground": light, "--ground-dark": dark } as CSSProperties;
}

/**
 * One of the site's small colour pictures (scripts/bold-pictures/build.mjs) on its own tinted ground, one file for both
 * themes: only the ground changes. It always sits beside words that name what it shows, so it's hidden from screen
 * readers. `framed` draws the ink edge for a picture on its own; one that fills the top of a card uses the card's edge.
 * With a mouse one part of it answers the pointer (PictureMotion, mounted once in SharedProviders).
 */
export function BoldPicture({ name, framed = false, eager = false, className }: { name: BoldPictureName; framed?: boolean; /** On the first screen: loaded with the page. */ eager?: boolean; className?: string }) {
  const p = BOLD_PICTURES[name];
  return (
    <span className={cn("block bg-(--ground) dark:bg-(--ground-dark)", framed && "border-2 border-foreground p-1.5", className)} style={pictureGround(name)} aria-hidden="true" data-spot={name}>
      {/* eslint-disable-next-line @next/next/no-img-element -- a static SVG drawn for this site */}
      <img src={p.src} alt="" width={p.width} height={p.height} loading={eager ? "eager" : "lazy"} decoding="async" draggable={false} className="block h-auto w-full" />
    </span>
  );
}
