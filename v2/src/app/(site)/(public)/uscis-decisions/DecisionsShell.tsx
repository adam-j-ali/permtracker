import { Skeleton } from "@/components/ui/skeleton";
import { PagePicture } from "@/components/ui/page-picture";
import { PAGE_TITLE } from "@/lib/pageTitle";

/**
 * The parts of /uscis-decisions that draw before its data: the frame, the heading, and the skeleton the page shows
 * while a day's decisions are read. The page renders the heading and, inside its Suspense boundary, this skeleton; the
 * route's loading.tsx renders the same two, so a tap on any link to the page, its loading state and the page's first
 * paint are one picture, and the only change a reader sees is the numbers arriving, never a blank wait.
 *
 * The skeleton holds the page's own sizes: the three tiles, the week's line, the chart, the day pick, the receipt box and
 * the list's first rows, so nothing below moves when the data comes.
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
        Every decision in our large sample of USCIS receipts, on the day USCIS&apos;s notice gives.
      </p>
    </header>
  );
}

export function DecisionsSkeleton() {
  return (
    <div role="status" aria-label="Loading the day's decisions" className="mt-8">
      <Skeleton variant="line" className="h-7 w-56" />
      <div className="mt-3 grid max-w-3xl grid-cols-2 gap-2 sm:grid-cols-4 sm:gap-3 [&>*]:min-w-0">
        <Skeleton className="col-span-2 h-[6.75rem] border-2" />
        <Skeleton className="h-[5.5rem] border-2 sm:h-full" />
        <Skeleton className="h-[5.5rem] border-2 sm:h-full" />
      </div>
      <Skeleton variant="line" className="mt-4 h-6 w-72 max-w-full" />
      <Skeleton variant="line" className="mt-10 h-7 w-64 max-w-full" />
      <Skeleton className="mt-4 h-56 max-w-3xl border-2" />
      <Skeleton className="mt-6 h-11 w-64" />
      <Skeleton className="mt-8 h-72 max-w-5xl border-2" />
      <div className="mt-12 grid gap-2">
        {[0, 1, 2, 3, 4].map((i) => (
          <Skeleton key={i} className="h-12" />
        ))}
      </div>
    </div>
  );
}
