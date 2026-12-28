"use client";

import type { ComponentProps } from "react";

import { BrowseList } from "@/components/entities/EntityBrowse";

/**
 * A long browse list drawn by the client from its entries (and still in the server's HTML, every link in it): drawn
 * on the server, hundreds of rows travelled twice, as HTML and as the page's data.
 */
export function BrowseListDrawn(props: ComponentProps<typeof BrowseList>) {
  return <BrowseList {...props} />;
}
