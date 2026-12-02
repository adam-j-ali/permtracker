"use client";

import { usePathname } from "next/navigation";

import { SiteBreadcrumbs } from "@/components/layout/SiteBreadcrumbs";
import type { DateSources } from "@/lib/pageDates";
import { isDataPath } from "@/lib/siteMap";
import { stageForPath } from "@/lib/stageLinks";
import { StageClosingBox, StageRoad } from "./StageNextStep";

/**
 * A data page's frame: the trail and the page's own step above it, the step's box and the road around it below.
 *
 * In the layout rather than on each page, so a page added tomorrow gets its frame by living at a data URL. `children`
 * is still a server component (it arrives as a prop), and `usePathname` keeps the pages static where reading a header
 * would not.
 *
 * Above the page: the breadcrumb trail, then the step's section menu (SectionMenu: its number on the road, its name and
 * its few pages). That replaced the 82-link data rail down the left edge (U1, Dec 1 2026), so a data page is as wide
 * as any other and carries the links beside it, not the whole site's. Every data page ends with the box for its step
 * (src/lib/stageLinks.ts), except the pages that already lead with one, and then the road around its step: the step
 * before, the next, the step's tool and its alert.
 */
/** Pages that carry their own case box, so the closing one would repeat it. */
const OWN_LOOKUP: readonly RegExp[] = [
  /^\/perm-case-status/,
  /^\/uscis-case-status/,
  // The bulletin's own pages and the priority date calculator carry the bulletin alert already.
  /^\/visa-bulletin/,
  /^\/tools\/priority-date-calculator/,
  /^\/perm-case-alerts$/,
  /^\/case-search/,
  /^\/perm-employers\/(?!compare$|under-review$|browse$)[^/]+$/,
  /^\/perm-attorneys\/(?!browse$)[^/]+$/,
  /^\/perm-queue\/\d{4}-\d{2}/,
];

/** The width the closing box and the road share with the data pages, most of which are this wide. */
const FRAME = "mx-auto w-full max-w-7xl px-4 sm:px-6";

export function DataShell({ children, sources }: { children: React.ReactNode; sources?: DateSources }) {
  const pathname = usePathname();
  if (!isDataPath(pathname)) {
    return (
      <>
        <SiteBreadcrumbs sources={sources} />
        {children}
      </>
    );
  }

  const stage = stageForPath(pathname);
  return (
    <div className="w-full pb-16">
      {/* The trail carries the step's section menu under it (SiteBreadcrumbs). */}
      <SiteBreadcrumbs sources={sources} />
      {children}
      {stage ? (
        <div className={FRAME}>
          {!OWN_LOOKUP.some((re) => re.test(pathname)) ? <StageClosingBox stage={stage} source="data-page-end" className="mt-16 max-w-5xl" /> : null}
          <StageRoad stage={stage} pathname={pathname} className="mt-12 max-w-5xl" />
        </div>
      ) : null}
    </div>
  );
}
