import { Skeleton } from "@/components/ui/skeleton";
import { PagePicture } from "@/components/ui/page-picture";

/**
 * The parts of /tools/wage-levels that draw before the page: the frame, the heading and its two lines, and the
 * outline of the tool (its pickers and the four levels). The page renders the heading from here and the route's
 * loading.tsx renders all of it, so a tap on a link here shows this page's outline at once (the owner, Dec 7 2026).
 */
export const WAGE_LEVELS_FRAME = "mx-auto w-full max-w-7xl px-4 pb-12 sm:px-6 sm:pb-16";

/** `loading`: the route's loading picture shows the title as a paragraph, so the streamed page's <h1> is the only one. */
export function WageLevelsHead({ loading = false }: { loading?: boolean } = {}) {
  const Title = loading ? "p" : "h1";
  return (
    <header>
      <PagePicture name="bars" />{" "}
      <Title className="font-heading text-4xl font-bold leading-tight sm:text-5xl">Prevailing wage levels</Title>{" "}
      <p className="mt-4 max-w-2xl text-lg leading-relaxed text-muted-foreground">
        DOL&apos;s four wage levels for an occupation in a metro or non-metro area, and the level your job will likely get
        by DOL&apos;s own method.
      </p>{" "}
      <p className="mt-3 max-w-2xl text-base leading-relaxed text-muted-foreground">
        The levels are read live from the OFLC wage search. Pick the series a determination was issued in and read it
        against the four.
      </p>
    </header>
  );
}

export function WageLevelsLoading() {
  return (
    <div className={WAGE_LEVELS_FRAME}>
      <div className="pt-10 sm:pt-12" />
      <WageLevelsHead loading />{" "}
      <div role="status" aria-label="Loading the wage levels" className="mt-10">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3 [&>*]:min-w-0">
          {[0, 1, 2].map((i) => (
            <div key={i} className="grid gap-1">
              <Skeleton variant="line" className="h-5 w-28" />
              <Skeleton className="h-11" />
            </div>
          ))}
        </div>
        <div className="mt-6 grid grid-cols-2 gap-3 lg:grid-cols-4 [&>*]:min-w-0">
          {[0, 1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-28 border-2" />
          ))}
        </div>
      </div>
    </div>
  );
}
