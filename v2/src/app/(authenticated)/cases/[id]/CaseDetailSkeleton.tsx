import { Skeleton } from "@/components/ui/skeleton";

/** The case page's shape while the case loads. A file of its own: the route's loading boundary is prefetched from every
 * list that links a case, and must not carry the page's scripts with it. */
export function CaseDetailSkeleton() {
  return (
    <div className="space-y-8" aria-busy={true}>
      <div className="space-y-4">
        <Skeleton variant="line" className="h-5 w-40" />
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0 flex-[1_1_16rem]">
            <Skeleton variant="line" className="h-9 w-72 max-w-full" />
            <Skeleton variant="line" className="mt-2 h-5 w-56" />
          </div>
          <div className="flex items-center gap-1">
            <Skeleton variant="block" className="size-11" />
            <Skeleton variant="block" className="size-11" />
            <Skeleton variant="block" className="h-11 w-32" />
            <Skeleton variant="block" className="size-11" />
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <Skeleton variant="line" className="h-7 w-40" />
          <Skeleton variant="line" className="h-7 w-24" />
          <Skeleton variant="line" className="h-7 w-28" />
        </div>
      </div>
      <div className="flex gap-2 border-b border-border pb-2">
        {[1, 2, 3, 4, 5, 6].map((i) => (
          <Skeleton key={i} variant="line" className="h-7 w-24" />
        ))}
      </div>
      <Skeleton variant="block" className="h-24" />
      <Skeleton variant="block" className="h-72" />
      <div className="grid grid-cols-1 gap-6 md:grid-cols-[1.8fr_1fr]">
        <Skeleton variant="block" className="h-56" />
        <Skeleton variant="block" className="h-56" />
      </div>
    </div>
  );
}
