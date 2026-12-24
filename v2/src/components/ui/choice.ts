import { cva } from "class-variance-authority";

/**
 * A choice in a row of choices: a filter, a view, a toggle. The chosen one is
 * solid lime with an ink edge and a small hard shadow, and says so with
 * `aria-pressed` (round 2, Oct 15 2026: the tinted pick read as nothing
 * chosen). One look for every such row on the site.
 *
 * Both states keep one weight: a label that turned bold when picked grew, and
 * pushed every choice after it sideways. The fill marks the pick.
 * The shared look is `.choice` in globals.css: a page prints dozens of these.
 */
export const choiceVariants = cva(
  "choice",
  {
    variants: {
      on: {
        // A pick that can't be pressed again (a list mid-load) keeps its ink on the lime: the muted grey vanished on it.
        true: "border-foreground bg-primary text-primary-foreground shadow-hard-sm disabled:text-primary-foreground",
        false: "border-foreground bg-card text-foreground hover:bg-accent disabled:text-muted-foreground",
      },
    },
    defaultVariants: { on: false },
  },
);
