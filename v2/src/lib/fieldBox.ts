/**
 * The one look of a select or a search box that stands on its own: 44px tall, 16px text (a phone zooms into anything
 * smaller), the 3:1 control line and the site's focus ring. Its width and margins are the page's own. A field drawn
 * inside another box (a table's row, a joined search bar) has no border of its own and doesn't take it.
 */
export const FIELD_BOX =
  "min-h-11 min-w-0 border-2 border-input bg-card px-3 text-base focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

/** A select in that box, under its label and as wide as its cell. */
export const FIELD_SELECT = `mt-1.5 block w-full ${FIELD_BOX}`;
