import type { ReactNode } from "react";
import { IntentLink } from "@/components/ui/intent-link";

import { SiteBreadcrumbs } from "@/components/layout/SiteBreadcrumbs";
import { choiceVariants } from "@/components/ui/choice";
import { Skeleton } from "@/components/ui/skeleton";
import { PagePicture } from "@/components/ui/page-picture";
import { NO_FILTERS, openJobsHref } from "@/lib/openJobs";
import { PAGE_TITLE } from "@/lib/pageTitle";
import { DEFAULT_FILTERS, finderHref } from "@/lib/sponsorFinder";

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

/** The finder's two views: employers by their record, and the jobs open now at some of them. Each opens on the job and the state the other was asked for. */
export function FinderViews({ on, job, state }: { on: "employers" | "jobs"; job: string; state: string | null }) {
  return (
    <nav aria-label="What to find" className="mt-6 flex flex-wrap gap-2">
      <IntentLink href={finderHref({ ...DEFAULT_FILTERS, job, state })} aria-current={on === "employers" ? "page" : undefined} className={choiceVariants({ on: on === "employers" })}>
        Employers
      </IntentLink>{" "}
      <IntentLink href={openJobsHref({ ...NO_FILTERS, title: job, place: state })} aria-current={on === "jobs" ? "page" : undefined} className={choiceVariants({ on: on === "jobs" })}>
        Open jobs
      </IntentLink>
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
        <Skeleton className="mt-2 h-11 w-48" />
        <Skeleton className="mt-5 h-11 w-40" />
      </div>
      {/* A screen at least, so what follows the page (the layout's own bands) is never drawn and then pushed down. */}
      <div className="mt-8 grid min-h-svh content-start gap-2">
        {[0, 1, 2, 3, 4, 5].map((i) => (
          <Skeleton key={i} className="h-16" />
        ))}
      </div>
    </SponsorFinderFrame>
  );
}
