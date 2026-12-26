"use client";

import AddCaseButton from "@/components/dashboard/AddCaseButton";
import { Skeleton } from "@/components/ui/skeleton";
import { APP_PAGE_TITLE } from "@/lib/pageTitle";

/**
 * The dashboard's heading. `firstName` undefined means the user is still
 * loading: only the greeting line waits, as a bar the height of the heading.
 * The lede and the button never change, so they never wait.
 */
export function DashboardHeading({
  firstName,
  isNewAccount = false,
  addCase = true,
}: {
  firstName: string | null | undefined;
  isNewAccount?: boolean;
  /** False with no case yet: the deadlines panel under it holds the one button. */
  addCase?: boolean;
}) {
  const greeting = isNewAccount ? "Welcome" : "Welcome back";
  return (
    <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
      <div className="min-w-0">
        {firstName === undefined ? (
          // The heading's own line box: text-3xl (1.875rem) and sm:text-4xl
          // (2.25rem) at leading-[1.08].
          <div className="flex h-[2.025rem] items-center sm:h-[2.43rem]">
            <Skeleton variant="line" className="h-7 w-64 sm:h-8" />
          </div>
        ) : (
          <h1 className={APP_PAGE_TITLE}>
            {firstName ? `${greeting}, ${firstName}` : greeting}
          </h1>
        )}
      </div>
      {addCase ? (
        <div className="shrink-0">
          <AddCaseButton />
        </div>
      ) : null}
    </div>
  );
}

/**
 * The dashboard while the account loads, before it's known which side the person is on: a heading bar and the page's
 * first blocks, with no label or button of either side's. dashboard/loading.tsx renders it, and the page keeps it until
 * the profile lands, so the route's loading state and the page's first paint are one picture. It named the case
 * manager's "Deadlines" and showed its button to people waiting on their own case.
 */
export function DashboardSkeleton() {
  return (
    <div className="space-y-8" aria-busy={true}>
      <div className="flex h-[2.025rem] items-center sm:h-[2.43rem]">
        <Skeleton variant="line" className="h-7 w-64 sm:h-8" />
      </div>
      <Skeleton variant="block" className="h-56" />
      <Skeleton variant="block" className="h-40" />
    </div>
  );
}
