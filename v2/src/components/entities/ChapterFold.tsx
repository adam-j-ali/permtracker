import type { ReactNode } from "react";
import { CaretDownIcon } from "@phosphor-icons/react/ssr";

import { FoldClose } from "@/components/ui/fold-close";
import { cn } from "@/lib/utils";

/**
 * A part of an entity page's chapter that waits behind one line: the newest lists, the peer lists, the older
 * years. A native `<details>`, so its words stay in the page for search, find-in-page and a link to an anchor
 * inside it (the browser opens it), and it works before any script runs. Folds sit on the tint, with no edge.
 *
 * Open, the line is an ink bar that stays in view while its part is read, and a button closes it from its end
 * (`.fold-live` in globals.css, components/ui/fold-close.tsx).
 *
 * The line says what opening it shows, in words a reader would look for. The parts inside keep their own headings.
 */
export function ChapterFold({
  summary,
  hint,
  children,
  className,
  anchored,
  phoneRow = false,
}: {
  /** What opening it shows: "Sponsors like this one". */
  summary: string;
  /** One more line, when the summary needs it. */
  hint?: ReactNode;
  children: ReactNode;
  className?: string;
  /** A link to the part this fold sits in opens it too (OpenOnHash). */
  anchored?: boolean;
  /** On a phone, a plain row like the folds it stands among (PhoneFold), its tint kept for a wide screen. */
  phoneRow?: boolean;
}) {
  return (
    // A link to something inside has the browser open the fold before React arrives: that's no mismatch.
    <details className={cn("fold-live group mt-6", className)} data-anchored={anchored ? "" : undefined} suppressHydrationWarning>
      <summary
        className={cn(
          "flex min-h-12 cursor-pointer list-none items-center justify-between gap-4 bg-tint px-4 py-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring [&::-webkit-details-marker]:hidden",
          phoneRow && "max-sm:bg-transparent max-sm:px-0 max-sm:py-2",
        )}
      >
        <span className="min-w-0">
          <span className="block font-heading text-lg font-bold underline-offset-4 group-hover:underline">{summary}</span>{" "}
          {hint ? <span className={cn("mt-0.5 block text-sm text-muted-foreground", phoneRow && "max-sm:mt-0 max-sm:text-base max-sm:text-soft")}>{hint}</span> : null}
        </span>{" "}
        <CaretDownIcon
          aria-hidden="true"
          weight="bold"
          className="size-5 shrink-0 text-muted-foreground transition-transform duration-150 group-open:rotate-180 motion-reduce:transition-none"
        />
      </summary>{" "}
      <div className="mt-4">{children}</div>{" "}
      <FoldClose />
    </details>
  );
}
