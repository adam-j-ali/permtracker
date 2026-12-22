"use client";

import { useMemo } from "react";

import { SharePicture } from "@/components/tools/SharePicture";
import { analytics } from "@/lib/analytics";
import { layoutSharePicture } from "@/lib/sharePictureLayouts";

import type { LinePictureProps } from "./LinePicture";

/** The drawing half of LinePicture: everything heavy is imported here, so it arrives only on the tap. */
export function LinePictureDrawn({ spec, line, file, event, day }: LinePictureProps) {
  const layout = useMemo(() => layoutSharePicture(spec), [spec]);
  return (
    <SharePicture
      layout={layout}
      alt={line}
      fileName={`permtracker-${file}.png`}
      title="PERM Tracker"
      what={spec.kind === "bars" ? spec.title : spec.kicker}
      quiet
      onShared={(how) => analytics.capture(event, { day, via: "picture", how })}
    />
  );
}
