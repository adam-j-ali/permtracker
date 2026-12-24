import { Skeleton } from "@/components/ui/skeleton";
import { PagePicture } from "@/components/ui/page-picture";

/**
 * The parts of /perm-employers/compare that draw before the employers are read: the frame, the heading and its
 * line, the pickers and the comparison's rows. The page renders the heading from here and the route's loading.tsx
 * renders all of it, so picking a pair shows this page's outline at once (the owner, Dec 7 2026).
 */
export const COMPARE_FRAME = "mx-auto w-full max-w-6xl px-4 pb-16 pt-10 sm:px-6 sm:pb-24 sm:pt-14";

/** `loading`: the route's loading picture shows the title as a paragraph, so the streamed page's <h1> is the only one. */
export function CompareHead({ loading = false }: { loading?: boolean } = {}) {
  const Title = loading ? "p" : "h1";
  return (
    <>
      <PagePicture name="scales" />{" "}
      <Title className="font-heading text-4xl font-bold leading-tight sm:text-5xl">Compare employers</Title>{" "}
      <p className="mt-4 max-w-3xl text-lg leading-relaxed text-muted-foreground">
        Two to four PERM sponsors next to each other, every figure from DOL&apos;s own files. No score: which one is the
        safer bet depends on your own case, and the numbers are here so you can weigh it.
      </p>
    </>
  );
}

export function CompareLoading() {
  return (
    <div className={COMPARE_FRAME}>
      <CompareHead loading />{" "}
      <div role="status" aria-label="Loading the comparison" className="mt-8">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 [&>*]:min-w-0">
          <Skeleton className="h-11" />
          <Skeleton className="h-11" />
        </div>
        <div className="mt-8 grid gap-2">
          {[0, 1, 2, 3, 4, 5, 6, 7].map((i) => (
            <Skeleton key={i} className="h-12" />
          ))}
        </div>
      </div>
    </div>
  );
}
