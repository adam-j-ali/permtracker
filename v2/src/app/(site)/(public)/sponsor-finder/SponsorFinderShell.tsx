import type { ReactNode } from "react";
import Link from "next/link";

import { SiteBreadcrumbs } from "@/components/layout/SiteBreadcrumbs";
import { choiceVariants } from "@/components/ui/choice";
import { Skeleton } from "@/components/ui/skeleton";
import { PagePicture } from "@/components/ui/page-picture";
import { NO_FILTERS, openJobsHref } from "@/lib/openJobs";
import { PAGE_TITLE } from "@/lib/pageTitle";
import { PATH } from "@/lib/sponsorFinder";

/**
 * The parts of /sponsor-finder that draw before its answer: the frame, the heading, and the outline of the filter form
 * and the employer list at their own sizes. The page renders the heading from here and the route's loading.tsx renders
 * all of it, so a tap on a link here, or a submitted search, shows this page's outline at once: a
 * reader sees the page taking shape, never a blank wait.
 */

/** Under the breadcrumb bar with the view's own day. The outline has no day to say yet, so it keeps the bar's height. */
export function SponsorFinderFrame({ date, children }: { date?: string; children: ReactNode }) {
  return (
    <>
      {date ? <SiteBreadcrumbs date={date} /> : <div className="h-14" />}{" "}
      <div className="mx-auto w-full max-w-6xl px-4 pb-12 pt-10 sm:px-6 sm:pb-16 sm:pt-12">{children}</div>
    </>
  );
}

/** `loading`: the route's loading picture shows the title as a paragraph, so the streamed page's <h1> is the only one. `children`: what a view says in place of the line under the title. */
export function SponsorFinderHead({ loading = false, children }: { loading?: boolean; children?: ReactNode } = {}) {
  const Title = loading ? "p" : "h1";
  return (
    <header className="max-w-3xl">
      <PagePicture name="find" />{" "}
      <Title className={PAGE_TITLE}>Find a green card sponsor</Title>{" "}
      {children ?? (
        <p className="mt-4 text-lg leading-relaxed text-muted-foreground">
          Employers that file PERM cases for your job, where you want to work, and what DOL&apos;s records show about each.
        </p>
      )}
    </header>
  );
}

/** The finder's two views: employers by their record, and the jobs open now at some of them. */
export function FinderViews({ on }: { on: "employers" | "jobs" }) {
  return (
    <nav aria-label="What to find" className="mt-6 flex flex-wrap gap-2">
      <Link href={PATH} aria-current={on === "employers" ? "page" : undefined} className={choiceVariants({ on: on === "employers" })}>
        Employers
      </Link>{" "}
      <Link href={openJobsHref(NO_FILTERS)} aria-current={on === "jobs" ? "page" : undefined} className={choiceVariants({ on: on === "jobs" })}>
        Open jobs
      </Link>
    </nav>
  );
}

function Field() {
  return (
    <div className="grid gap-1">
      <Skeleton variant="line" className="h-5 w-24" />
      <Skeleton className="h-11" />
    </div>
  );
}

export function SponsorFinderLoading() {
  return (
    <SponsorFinderFrame>
      <SponsorFinderHead loading />{" "}
      <div role="status" aria-label="Finding sponsors" className="mt-8 object p-5 sm:p-6">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 [&>*]:min-w-0">
          <Field />
          <Field />
        </div>
        <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 [&>*]:min-w-0">
          {[0, 1, 2, 3, 4, 5].map((i) => (
            <Field key={i} />
          ))}
        </div>
        <div className="mt-4 flex flex-wrap gap-x-6 gap-y-2">
          {[13, 15, 14, 9, 11].map((w, i) => (
            <Skeleton key={i} className="h-11" style={{ width: `${w}rem` }} />
          ))}
        </div>
        <Skeleton className="mt-5 h-11 w-40" />
      </div>
      <div className="mt-8 grid gap-2">
        {[0, 1, 2, 3, 4, 5].map((i) => (
          <Skeleton key={i} className="h-16" />
        ))}
      </div>
    </SponsorFinderFrame>
  );
}
