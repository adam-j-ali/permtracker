"use client";

/**
 * ScreenshotFigure
 *
 * A picture inside an article (a capture of the site, a page of a form, a
 * photograph) with an optional step number, caption and credit. A click
 * opens it full size.
 *
 * A capture of a page has a copy taken at a phone's width (phoneFigures.json), shown there in its place: the wide one
 * prints its words about 6px tall on a phone. Both load lazily, and a picture that isn't shown is never fetched.
 */

import { keepWhole } from "@/components/ui/keep-whole";
import { SiteImage } from "@/components/ui/site-image";
import { Lightbox } from "@/components/ui/lightbox";
import phoneFigures from "@/lib/content/phoneFigures.json";
import { cn } from "@/lib/utils";

interface ScreenshotFigureProps {
  /** Image source path (relative to public/) */
  src: string;
  /** Alt text for accessibility */
  alt: string;
  /** Optional caption below the image */
  caption?: string;
  /** Optional step number badge (top-left corner) */
  step?: number;
  /** Optional max width constraint */
  maxWidth?: number;
  /** Aspect ratio (width/height). Defaults to 16/9. */
  aspectRatio?: number;
  /** Who made the picture, printed after the caption ("Photo: Harris & Ewing, Library of Congress") */
  credit?: string;
  /** Where the picture comes from; the credit links to it */
  creditHref?: string;
}

/** A capture's copy for a phone (phoneFigures.json): its size, the day it was taken, and its own alt text if it differs. */
interface PhoneCopy {
  size: number[];
  taken?: string;
  alt?: string;
}

/** A credit that ends in the day its picture was taken, with the phone copy's own day where a phone shows that one. */
function CreditWords({ credit, phone }: { credit: string; phone: PhoneCopy | undefined }) {
  const day = /[A-Z][a-z]+ \d{1,2}, \d{4}$/.exec(credit)?.[0];
  if (!phone?.taken || !day || day === phone.taken) return credit;
  return (
    <>
      {credit.slice(0, -day.length)}
      <span className="max-sm:hidden">{day}</span>{" "}
      <span className="sm:hidden">{phone.taken}</span>
    </>
  );
}

export default function ScreenshotFigure({
  src,
  alt,
  caption,
  step,
  maxWidth = 800,
  aspectRatio = 16 / 9,
  credit,
  creditHref,
}: ScreenshotFigureProps) {
  const phone = (phoneFigures as Record<string, PhoneCopy | undefined>)[src];
  return (
    <figure className="not-prose my-8" style={{ maxWidth }}>
      <Lightbox src={src} alt={alt} caption={caption}>
        <div className="relative border-border overflow-hidden border">
          {/* Step badge */}
          {step !== undefined && (
            // A phone's copy is cropped close to its words, so there the number stands above the picture, never over it.
            <div
              className={cn(
                "absolute left-0 top-0 z-10 flex h-8 w-8 items-center justify-center border-b-2 border-r-2 border-border bg-primary font-mono text-sm font-bold text-black",
                phone && "max-sm:static",
              )}
            >
              {step}
            </div>
          )}

          <SiteImage
            src={src}
            alt={alt}
            width={maxWidth}
            height={Math.round(maxWidth / aspectRatio)}
            className={cn("w-full h-auto", phone && "max-sm:hidden")}
            sizes="(max-width: 768px) 100vw, 800px"
          />
          {phone ? (
            <SiteImage
              src={src.replace(/\.webp$/, "-phone.webp")}
              alt={phone.alt ?? alt}
              width={phone.size[0]}
              height={phone.size[1]}
              className="h-auto w-full sm:hidden"
              sizes="100vw"
            />
          ) : null}
        </div>
      </Lightbox>

      {caption || credit ? (
        <figcaption className="mt-2 text-sm text-muted-foreground">
          {caption ? keepWhole(caption) : null}
          {caption && credit ? " " : null}
          {credit ? (
            // The credit on its own line, so it never reads as the caption's last sentence.
            creditHref ? (
              <a href={creditHref} rel="noopener" target="_blank" className="link flex w-fit min-h-11 items-center">
                <span>
                  <CreditWords credit={credit} phone={phone} />
                </span>
              </a>
            ) : (
              <span className="block">
                <CreditWords credit={credit} phone={phone} />
              </span>
            )
          ) : null}
        </figcaption>
      ) : null}
    </figure>
  );
}
