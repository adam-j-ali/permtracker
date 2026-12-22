"use client";

import dynamic from "next/dynamic";

import type { PictureSpec } from "@/lib/shareSpecs";

export interface LinePictureProps {
  spec: PictureSpec;
  /** The share line beside it: the same facts, said as the picture's description. */
  line: string;
  /** The file's name after "permtracker-": never holds a case or receipt number. */
  file: string;
  /** The line's own analytics event and day, so a picture counts beside the line. */
  event: string;
  day: string;
}

const Drawn = dynamic(() => import("./LinePictureDrawn").then((m) => m.LinePictureDrawn), {
  ssr: false,
  loading: () => <p className="text-base">Drawing the picture&hellip;</p>,
});

/** A share line's picture, for ShareLine's `picture`: its drawing code loads only once it's asked for. */
export function LinePicture(props: LinePictureProps) {
  return <Drawn {...props} />;
}
