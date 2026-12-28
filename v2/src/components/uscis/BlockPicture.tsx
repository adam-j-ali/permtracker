"use client";

import { useMemo } from "react";

import { SharePicture } from "@/components/tools/SharePicture";
import { analytics } from "@/lib/analytics";
import { columnsInWords, formDays, type ApprovalDays } from "@/lib/blockDays";
import { layoutBlockPicture } from "@/lib/blockPicture";
import type { BlockFormChoice } from "@/lib/uscisSample";

/**
 * A receipt block's card as a square picture to share, from the forms picked on it, with the share line as its
 * description (the columns a day in words after it). Loaded only when asked for (the share line's "Make a picture"), so the block pages don't carry the
 * drawing code. A share or save records the line's own event, as a picture.
 */
export function BlockPicture({
  block,
  asOf,
  picks,
  every,
  received,
  noun,
  days,
  line,
}: {
  block: string;
  asOf: string;
  picks: readonly BlockFormChoice[];
  every: boolean;
  received?: { from: string; to: string };
  noun?: "block" | "range";
  /** The approvals each day by form, as on the card. */
  days?: ApprovalDays | null;
  /** The share line beside it: the same facts, said as the picture's description. */
  line: string;
}) {
  const layout = useMemo(() => layoutBlockPicture(block, asOf, picks, { every, received }, noun, days), [block, asOf, picks, every, received, noun, days]);
  const forms = picks.filter((c) => c.key !== "all").map((c) => c.key);
  const fileName = `permtracker-${[block, ...forms].join("-").toLowerCase().replace(/[^a-z0-9-]+/g, "")}.png`;
  return (
    <SharePicture
      layout={layout}
      alt={[line, picks.length === 1 ? columnsInWords(formDays(days, picks[0]!.key)) : null].filter(Boolean).join(" ")}
      fileName={fileName}
      title={`${block} on PERM Tracker`}
      what={block}
      quiet
      onShared={(how) => analytics.capture("block_line_shared", { day: asOf, via: "picture", how })}
    />
  );
}
