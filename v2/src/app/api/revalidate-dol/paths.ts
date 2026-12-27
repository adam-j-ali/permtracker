/**
 * The pages that render DOL's processing-times snapshot.
 *
 * IN ITS OWN MODULE BECAUSE A `route.ts` MAY NOT EXPORT ANYTHING ELSE. Next
 * generates a type for every route file that constrains its exports to the
 * known handler names, so `export const DOL_PAGES` from `route.ts` fails the
 * build with `Property 'DOL_PAGES' is incompatible with index signature ...
 * not assignable to type 'never'`. That is a TYPE-GENERATION error, so it does
 * not appear in `pnpm typecheck` or in `next dev`; it only surfaces in
 * `next build`, after a full compile. Colocated here, next to `route.ts`, the
 * same way `api/chat/create-tools.ts` sits beside its route.
 *
 * Derived by following `getProcessingTimes()` and `lib/db/estimate` to their
 * consumers. Two deliberate omissions:
 *
 *   - `/perm-queue/[month]` is ~39 generated pages. They read the snapshot, but
 *     they carry `revalidate = 3600` and self-heal within the hour, and
 *     expiring a whole generated tail in one call is precisely the cost mistake
 *     the employer endpoint exists to avoid. Left to its own window.
 *   - `/perm-case-status` is fully dynamic (no `revalidate`), so there is no
 *     cached copy to expire.
 *
 * `/perm-queue` (the PERM board, which carries the processing times since Dec 2026) already has a short window and
 * gains the least here, but it does render the number, and one extra render on
 * the ~4 days a month DOL moves is not worth an exception that would later read
 * as an oversight.
 *
 * `route.test.ts` re-derives this list from everything each page renders (test-utils/pageReads.ts: its parts, the
 * shared components and the readers they call), so a page added later cannot quietly start serving a stale figure.
 */
import { BADGE_KINDS } from "@/lib/badge";

export const DOL_PAGES = [
  "/",
  // The hub's queue tape flags the month DOL is deciding (lib/db/dolPosition.ts).
  "/today",
  "/login",
  "/signup",
  "/faq",
  "/llms.txt",
  "/perm-queue",
  "/perm-rfi-audit",
  // The one stage page that prints DOL's posted month: reconsideration requests, until DOL dropped the line.
  "/perm-rfi-audit/reconsideration-appeals",
  "/tools/pwd-calculator",
  // Each status's line names DOL's own published month beside the census.
  "/perm-case-statuses",
  // Works back from a start date with DOL's own times for a wage request and a PERM.
  "/for-employers",
  // The seasonal programs' board prints DOL's processing months for H-2A and H-2B.
  "/seasonal-cases",
  // The embeds other sites carry draw the same figures as the pages they come from.
  "/embed/perm-processing-times",
  "/embed/perm-queue",
  "/embed/perm-timeline",
  "/embed/pwd-queue",
  // Prints the month DOL is issuing wage determinations on, and flags it on its chart.
  "/pwd-cases",
  "/tools/green-card-timeline",
  "/how-perm-works",
  "/tools/perm-timeline-calculator",
  // The month alerts answer with where each queue is.
  "/perm-case-alerts",
  // The catalogue page reads the snapshot ITSELF: it prints federal figures
  // inline from one read, so it is on this list.
  "/badges",
  // Prints where DOL's analyst review stood at every reading.
  "/perm-by-the-numbers",
  "/open-data",
  "/open-data/dol-processing-times.csv",
  "/open-data/dol-processing-times.json",
  // The queue drawing in this guide prints DOL's published month with its date.
  "/guides/how-the-perm-queue-works",
  // ...and this one DOL's published wage-request month.
  "/guides/track-a-prevailing-wage-request",
  // Every badge's canonical path, DERIVED rather than hand-listed. A hand list
  // fell behind the registry the same day six kinds were added, and the file
  // said "keep in step with BADGE_KINDS" in a comment, which is not a thing
  // that fails. Deriving makes the drift impossible instead of detectable.
  //
  // Only the canonical `<kind>.svg` form is expired here. The style and theme
  // variants are the same figure in another shape and self-heal within their
  // own 24-hour window; expiring ~200 of them on the four days a month DOL
  // moves is the cost mistake `/perm-queue/[month]` is already excluded for.
  ...BADGE_KINDS.map((k) => `/badge/${k}.svg`),
];

/**
 * The article parts that print DOL's figures (`<DolNow />` and the queue drawings among them). Every article using
 * one is expired too, found by reading the articles each run (`postsUsing`), so a new article needs no entry here;
 * `route.test.ts` derives this list from what each part renders.
 */
export const DOL_PARTS = ["DolNow", "PwdQueueFigure", "QueueFigure", "ReconsiderationNow"] as const;
