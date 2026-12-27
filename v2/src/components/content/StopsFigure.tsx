import type { ReactNode } from "react";

import { ArticleFigure } from "@/components/content/ArticleFigure";
import { PictureStops, type PictureStop } from "@/components/ui/picture-stops";

/** The site's picture stops inside an article: steps in order, or with `loose` a few things that all hold at once. */
export function StopsFigure({ stops, loose, title, note }: { stops: readonly PictureStop[]; loose?: boolean; title?: string; note?: ReactNode }) {
  return (
    <ArticleFigure title={title} note={note}>
      <PictureStops stops={stops} label={title} loose={loose} />
    </ArticleFigure>
  );
}
