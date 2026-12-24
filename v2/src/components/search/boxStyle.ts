/**
 * The one look of a box that looks something up, wherever it sits: the field and its button joined inside one ink edge,
 * 56px tall, the button the only lime thing in it. The row draws the focus ring, so the whole box answers a tap in the
 * field. A list that opens from the field hangs from the row, as wide as the field and the button together: the field's
 * own wrapper is `static`, so what's positioned inside it reads the row.
 */
export const BOX_ROW =
  "relative flex h-14 items-stretch border-2 border-foreground bg-card has-[input:focus]:ring-3 has-[input:focus]:ring-ring has-[input:focus]:ring-offset-2 has-[input:focus]:ring-offset-background";
/** The field's wrapper (RecentSearchesField). */
export const BOX_FIELD = "static min-w-0 flex-1";
export const BOX_INPUT = "h-full w-full min-w-0 bg-transparent px-3.5 text-base placeholder:text-muted-foreground focus:outline-none sm:px-4 sm:text-lg";
export const BOX_BUTTON =
  "inline-flex shrink-0 items-center justify-center gap-2 border-l-2 border-foreground bg-primary px-5 font-heading text-base font-bold text-black hover:bg-primary-hover focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-inset focus-visible:ring-black sm:text-lg";
