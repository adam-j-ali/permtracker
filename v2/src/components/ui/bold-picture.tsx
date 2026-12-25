import type { CSSProperties } from "react";

import { BOLD_PICTURES, type BoldPictureName } from "@/lib/boldPictures";
import { cn } from "@/lib/utils";

/** A picture's own ground, light and dark, for the panel it fills (`bg-(--ground) dark:bg-(--ground-dark)`). */
export function pictureGround(name: BoldPictureName): CSSProperties {
  const [light, dark] = BOLD_PICTURES[name].ground;
  return { "--ground": light, "--ground-dark": dark } as CSSProperties;
}

/** From this width up a picture standing alone has the room its 3D drawing needs. */
const BIG = "(min-width: 40rem)";

/**
 * One of the site's small colour pictures on its own tinted ground, one file for both themes: only the ground changes.
 * Every picture is drawn twice: flat (scripts/bold-pictures/flat.mjs), for wherever it's small, in a set, in a sequence
 * or shows a state, and in 3D (build.mjs) for `big`, the one picture standing alone on a page or an empty screen; a
 * phone draws that one flat too. It always sits beside words that name what it shows, so it's hidden from screen
 * readers. `framed` draws the ink edge for a picture on its own; one that fills the top of a card uses the card's edge.
 * With a mouse one part of the 3D one answers the pointer (PictureMotion, mounted once in SharedProviders).
 */
export function BoldPicture({ name, framed = false, eager = false, big = false, className }: { name: BoldPictureName; framed?: boolean; /** On the first screen: loaded with the page. */ eager?: boolean; /** The one picture standing alone: 3D where there's room. */ big?: boolean; className?: string }) {
  const p = BOLD_PICTURES[name];
  const img = (
    // eslint-disable-next-line @next/next/no-img-element -- a static SVG drawn for this site
    <img src={`/images/flat/${name}.svg`} alt="" width={p.width} height={p.height} loading={eager ? "eager" : "lazy"} decoding="async" draggable={false} className="block h-auto w-full" />
  );
  return (
    <span className={cn("block bg-(--ground) dark:bg-(--ground-dark)", framed && "border-2 border-foreground p-1.5", className)} style={pictureGround(name)} aria-hidden="true" {...(big ? { "data-spot": name } : {})}>
      {big ? (
        <picture className="contents">
          <source media={BIG} srcSet={p.src} />
          {img}
        </picture>
      ) : (
        img
      )}
    </span>
  );
}
