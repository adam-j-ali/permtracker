"use client";

import type { ComponentProps } from "react";

import { BoardTable } from "@/components/community/TimelineBoard";

/**
 * The shared timelines' table, drawn by the client from its rows (and still in the server's HTML): drawn on the
 * server, the table travelled twice, as HTML and as the page's data.
 */
export function BoardTableDrawn(props: ComponentProps<typeof BoardTable>) {
  return <BoardTable {...props} />;
}
