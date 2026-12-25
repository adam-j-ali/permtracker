import { Skeleton } from "@/components/ui/skeleton";
import { PagePicture } from "@/components/ui/page-picture";
import { PAGE_TITLE } from "@/lib/pageTitle";

/**
 * The parts of /uscis-decisions that draw before its data: the frame, the heading, and the skeleton the page shows
 * while a day's decisions are read. The page renders the heading and, inside its Suspense boundary, this skeleton; the
 * route's loading.tsx renders the same two, so a tap on any link to the page, its loading state and the page's first
 * paint are one picture, and the only change a reader sees is the numbers arriving, never a blank wait.
 *
 * The skeleton holds the page's own sizes: a row of day chips, the three tiles, the "Every decision" button, the receipt box, the
 * filters' heading and chips, and the list's first rows, so nothing below moves when the data comes.
 */
export const DECISIONS_FRAME = "mx-auto w-full max-w-7xl px-4 pb-12 sm:px-6 sm:pb-16";

/** `loading`: the route's loading picture shows the title as a paragraph, so the streamed page's <h1> is the only one. */
export function DecisionsHead({ loading = false }: { loading?: boolean } = {}) {
  const Title = loading ? "p" : "h1";
  return (
    <header className="max-w-3xl">
      <PagePicture name="date" />{" "}
      <Title className={PAGE_TITLE}>USCIS decisions by day</Title>{" "}
      <p className="mt-4 text-lg leading-relaxed text-muted-foreground">
        Every decision our sample read on USCIS&apos;s own Case Status page, on the day USCIS&apos;s notice gives.
      </p>
    </header>
  );
}

export function DecisionsSkeleton() {
  return (
    <div role="status" aria-label="Loading the day's decisions" className="mt-8">
      <div className="flex flex-wrap gap-2">
        {[7.5, 7.5, 6.5, 7, 7, 6.5, 7.5].map((w, i) => (
          <Skeleton key={i} className="h-11" style={{ width: `${w}rem` }} />
        ))}
      </div>
      <Skeleton variant="line" className="mt-6 h-7 w-56" />
      <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-3 [&>*]:min-w-0">
        {[0, 1, 2].map((i) => (
          <Skeleton key={i} className="h-[6.75rem] border-2" />
        ))}
      </div>
      <Skeleton className="mt-3 h-11 w-56" />
      <Skeleton className="mt-8 h-72 max-w-5xl border-2" />
      <Skeleton variant="line" className="mt-10 h-7 w-48" />
      <div className="mt-5 flex flex-wrap gap-2">
        {[6.5, 6.5, 6, 5.5, 5.5, 5.5].map((w, i) => (
          <Skeleton key={i} className="h-11" style={{ width: `${w}rem` }} />
        ))}
      </div>
      <div className="mt-8 grid gap-2">
        {[0, 1, 2, 3, 4].map((i) => (
          <Skeleton key={i} className="h-12" />
        ))}
      </div>
    </div>
  );
}
