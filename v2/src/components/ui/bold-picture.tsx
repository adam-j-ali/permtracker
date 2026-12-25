import type { CSSProperties } from "react";

import { BOLD_PICTURES, type BoldPictureName } from "@/lib/boldPictures";
import { cn } from "@/lib/utils";

/** A picture's own ground, light and dark, for the panel it fills (`bg-(--ground) dark:bg-(--ground-dark)`). */
export function pictureGround(name: BoldPictureName): CSSProperties {
  const [light, dark] = BOLD_PICTURES[name].ground;
  return { "--ground": light, "--ground-dark": dark } as CSSProperties;
}

/**
 * One of the site's small colour pictures on its own tinted ground, one file for both themes: only the ground changes.
 * The 3D drawing (scripts/bold-pictures/build.mjs) is the site's picture: the home page, a page's opening, a topic's
 * card, an empty screen. `flat` takes the straight-on drawing of the same thing (flat.mjs) where the 3D one gets busy:
 * a step in a sequence, a state (done, now, not yet), or a picture about 64 pixels wide beside a choice in a form.
 * It always sits beside words that name what it shows, so it's hidden from screen readers. `framed` draws the ink edge
 * for a picture on its own; one that fills the top of a card uses the card's edge. With a mouse one part of the 3D one
 * answers the pointer (PictureMotion, mounted once in SharedProviders).
 */
export function BoldPicture({ name, framed = false, eager = false, flat = false, className }: { name: BoldPictureName; framed?: boolean; /** On the first screen: loaded with the page. */ eager?: boolean; /** Small, in a sequence or showing a state: the straight-on drawing. */ flat?: boolean; className?: string }) {
  const p = BOLD_PICTURES[name];
  return (
    <span className={cn("block bg-(--ground) dark:bg-(--ground-dark)", framed && "border-2 border-foreground p-1.5", className)} style={pictureGround(name)} aria-hidden="true" {...(flat ? {} : { "data-spot": name })}>
      {/* eslint-disable-next-line @next/next/no-img-element -- a static SVG drawn for this site */}
      <img src={flat ? `/images/flat/${name}.svg` : p.src} alt="" width={p.width} height={p.height} loading={eager ? "eager" : "lazy"} decoding="async" draggable={false} className="block h-auto w-full" />
    </span>
  );
}
