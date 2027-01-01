"use client";

import { useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { WarningIcon, CaretDownIcon } from "@phosphor-icons/react";

import type { FlagNotice } from "@/lib/flagNotice";
import { NOTICE_PLACE, rememberNoticeHeight } from "@/lib/flagNoticeSpace";
import { isDataPath } from "@/lib/siteMap";
import { checkedLabel } from "@/lib/time";
import { cn } from "@/lib/utils";

/**
 * DOL's own notice on FLAG, at the top of every public page while it's up
 * (a maintenance window, an outage), because every status on the site comes
 * from FLAG and a reader should know why one hasn't moved.
 *
 * Fetched after the page loads (`/api/flag-notice`, cached five minutes), so
 * a notice that has since ended doesn't stay in a page's cached HTML. The home
 * page also draws the one up when it was rendered (`initial`), so it's there
 * from the first paint; it's redrawn when the notice changes. Elsewhere its
 * place is held at the height it last had (`flagNoticeSpace.ts`). One line, the
 * notice's own title; what it means here and DOL's words, kept whole, behind it.
 */
export function FlagNoticeBanner({ initial, atHome = false }: { initial?: FlagNotice | null; atHome?: boolean }) {
  const [notice, setNotice] = useState<FlagNotice | null>(initial ?? null);
  const placeRef = useRef<HTMLDivElement>(null);
  const path = usePathname() ?? "";
  // On a data page a phone shows the data menu's tab at the left edge; leave it room.
  const dataPage = isDataPath(path);
  // The home page draws its own, from its cached HTML: the layout's leaves it to that one.
  const elsewhere = path === "/" && !atHome;
  useEffect(() => {
    if (elsewhere) return;
    let live = true;
    fetch("/api/flag-notice")
      .then((r) => (r.ok ? r.json() : null))
      .then((j: { notice?: FlagNotice | null } | null) => {
        if (!live || !j) return;
        setNotice(j.notice ?? null);
        if (!j.notice) rememberNoticeHeight(0);
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [elsewhere]);
  // Measured closed, as the next page will first draw it.
  useEffect(() => {
    const place = placeRef.current;
    if (notice && place && !place.querySelector("details[open]")) rememberNoticeHeight(place.offsetHeight);
  }, [notice]);
  if (elsewhere) return null;
  const banner = notice && (
    <section aria-label="DOL notice on FLAG" className="border-b-2 border-data-warn bg-card">
      {/* One line above every page's own title: on a phone the notice once took 186 of 844 px and pushed most pages'
          answers below the first screen (Dec 8 2026). What it means here and DOL's own words sit behind the line. */}
      <details className={cn("group mx-auto max-w-[1200px] px-4 sm:px-6", dataPage && "max-lg:pl-14")}>
        <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 py-1.5 text-base font-semibold [&::-webkit-details-marker]:hidden">
          <WarningIcon size={20} weight="fill" aria-hidden="true" className="shrink-0 text-data-warn-ink" />{" "}
          <span className="min-w-0 flex-1">
            DOL notice on FLAG{notice.heading ? `: ${notice.heading}` : ""}{" "}
          </span>{" "}
          <CaretDownIcon size={14} weight="bold" aria-hidden="true" className="shrink-0 fold-caret" />
        </summary>{" "}
        <div className="pb-3 pl-7 text-sm">
          <p className="text-soft">
            Every status here comes from FLAG, so a change may show late. Read on flag.dol.gov{" "}
            {checkedLabel(notice.checkedAt)}.
          </p>{" "}
          {notice.body ? <p className="mt-2 max-w-3xl leading-relaxed text-soft">{notice.body}</p> : null}
        </div>
      </details>
    </section>
  );
  return (
    <div ref={placeRef} className={NOTICE_PLACE}>
      {banner}
    </div>
  );
}
