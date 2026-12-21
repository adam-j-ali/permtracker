"use client";

import { useMemo } from "react";

import { SharePicture } from "@/components/tools/SharePicture";
import { analytics } from "@/lib/analytics";
import type { HoldAnswer } from "@/lib/employerStages";
import { layoutHoldPicture } from "@/lib/holdPicture";

/**
 * One employer's hold answer as a square picture to share, with the share line as its description. Loaded only when
 * asked for (the share line's "Make a picture"), so the under-review page doesn't carry the drawing code. A share or
 * save records the line's own event, as a picture.
 */
export function HoldPicture({
  name,
  slug,
  answer,
  asOf,
  line,
}: {
  name: string;
  slug: string;
  answer: HoldAnswer;
  asOf: string;
  /** The share line beside it: the same facts, said as the picture's description. */
  line: string;
}) {
  const layout = useMemo(() => layoutHoldPicture(name, answer, asOf), [name, answer, asOf]);
  return (
    <SharePicture
      layout={layout}
      alt={line}
      fileName={`permtracker-${slug.replace(/[^a-z0-9-]+/g, "")}-hold.png`}
      title={`${name}: PERM hold check`}
      what={name}
      quiet
      onShared={(how) => analytics.capture("hold_line_shared", { day: asOf, via: "picture", how })}
    />
  );
}
