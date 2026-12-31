import { Skeleton } from "@/components/ui/skeleton";

const PLACEHOLDER_ROWS = 6;

/** The rows' place while they load. */
export function RowsSkeleton() {
  return (
    <div aria-hidden="true" className="space-y-3">
      {Array.from({ length: PLACEHOLDER_ROWS }, (_, i) => (
        <Skeleton key={i} className="h-11 w-full" />
      ))}
    </div>
  );
}
