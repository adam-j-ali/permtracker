"use client";

import { IntentLink } from "@/components/ui/intent-link";
import { usePathname } from "next/navigation";
import { CaretLeftIcon, CaretRightIcon, ClockIcon } from "@phosphor-icons/react";

import { LiveTag, useLive, useReadToday } from "@/components/data/LiveTag";
import { JsonLdScript } from "@/components/seo/JsonLdScript";
import { isArticlePath } from "@/lib/breadcrumbNames";
import { breadcrumbSchema, breadcrumbTrail, trailEndsAtPage, trailNamesPage } from "@/lib/breadcrumbs";
import { LIVE_SOURCE } from "@/lib/live";
import { isDataPath } from "@/lib/siteMap";
import { SITE_URL } from "@/lib/constants/site";
import { SCHEMA_IDS } from "@/lib/structuredData";
import { OWN_DATE, OWN_PAGE_NODE, pageDate, routeOf, STATES_ITS_DATE, type DateSources } from "@/lib/pageDates";
import { cn } from "@/lib/utils";
import { longDate, monthDay } from "@convex/lib/months";
import { checkedLabel, clockLabel, easternDay } from "@convex/lib/time";

/**
 * The breadcrumb bar under the header on every public page but the home page.
 *
 * Rendered once, by the public layout, from the page's URL (lib/breadcrumbs.ts),
 * so every page gets the same trail and the same look. `usePathname` keeps the
 * pages static; reading a header would make them dynamic.
 *
 * It also emits the BreadcrumbList for pages the menus name. A detail page
 * emits its own with its name through `breadcrumbSchema(path, name)`, so a
 * page never carries two.
 *
 * An article renders its own copy with `pageName` (its title), in the same
 * place: articles have no data rail, so the page's first element sits exactly
 * where the layout's bar would. The layout's copy steps aside on those paths.
 *
 * It also says when the page last changed: "Updated <day>" at the end of the
 * line, and the same day as the page's WebPage `dateModified`, both from
 * `pageDate` (lib/pageDates.ts), which the sitemap's lastmod reads too. The
 * layout passes the data days in `sources`. A page whose day only it can
 * work out (an employer, a bulletin month, the H-1B rankings) renders its own
 * copy with `date`, and the layout's copy steps aside there as on articles.
 *
 * A page whose figures refresh by themselves (LIVE_SOURCE) also carries the "Live" tag and the time of the last read.
 */
export function SiteBreadcrumbs({
  pageName,
  inColumn = false,
  date,
  sources,
  checkedAt,
}: {
  pageName?: string;
  /** Inside the data shell's content column: no centring of its own, so the
   *  rail can run from the header down and the trail sits beside it. */
  inColumn?: boolean;
  /** The page's own day (YYYY-MM-DD), from a page that works it out itself. */
  date?: string;
  /** The data days, from the layout, for `pageDate`. */
  sources?: DateSources;
  /** When the page's own live figures were read (epoch ms), from a page that passes its `date`. */
  checkedAt?: number | null;
} = {}) {
  const pathname = usePathname();
  const readRoute = routeOf(pathname);
  const source = readRoute ? LIVE_SOURCE[readRoute] : undefined;
  const readAt = checkedAt ?? (source ? sources?.readAt?.[source] : null) ?? null;
  const live = useLive(readAt);
  const timeAlone = useReadToday(readAt) && live;
  if (!pageName && isArticlePath(pathname)) return null;
  const route = routeOf(pathname);
  const ownCopy = Boolean(pageName) || date !== undefined;
  if (!ownCopy && route && OWN_DATE.has(route)) return null;
  // A page whose own heading states its date shows no second one, so its hidden data claims none either.
  const statesOwn = Boolean(route && STATES_ITS_DATE.has(route));
  const updated = statesOwn ? null : (date ?? (route && sources && !pageName ? pageDate(route, sources) : null));
  const page = updated && !(route && OWN_PAGE_NODE.has(route)) ? <PageDateSchema path={pathname} date={updated} /> : null;
  const base = breadcrumbTrail(pathname);
  // An article that is also a named page (the corrections log) already ends the trail: it keeps its one name, once.
  const named = base.length > 0 && base[base.length - 1]!.href === pathname;
  const trail = pageName && base.length > 0 && !named ? [...base, { name: pageName, href: pathname }] : base;
  // The home page has no trail; it still says when it changed, to search.
  if (trail.length === 0) return page;
  const endsAtPage = Boolean(pageName) || trailEndsAtPage(pathname);
  const emitsList = !pageName && trailNamesPage(pathname);
  const day = updated ? longDate(updated) : null;
  // The page one step up the trail: the phone's whole trail.
  const up = trail.length > 1 ? trail[endsAtPage ? trail.length - 2 : trail.length - 1]! : null;
  // A page's own copy sits where the layout's would: in the content column
  // beside the rail on a data page.
  const column = inColumn || (date !== undefined && isDataPath(pathname));

  return (
    // One quiet line of text above the page, aligned with its content. It
    // doesn't stick and carries the trail and the day the page last changed.
    <div
      className={cn(
        // A phone keeps one row: the day holds its width and the link up gives way, truncating. Wider, the day takes a
        // line of its own when it doesn't fit beside the trail.
        "flex items-center justify-between gap-x-3 sm:flex-wrap sm:gap-x-6",
        // Beside the rail, below lg, the trail starts past the rail's 44px
        // handle, which is fixed on the screen's left edge at this height.
        column ? "w-full pl-10 pr-4 pt-3 sm:pr-6 lg:pl-6" : "mx-auto w-full max-w-[1440px] px-4 pt-3 sm:px-6",
      )}
    >
      {page}
      <nav aria-label="Breadcrumb" className="min-w-0 flex-auto sm:flex-none">
        {emitsList ? <JsonLdScript schema={breadcrumbSchema(pathname)} /> : null}
        {/* On a phone the trail is one link up, to the page above this one: the page's own name is its H1, and a
            whole trail wrapped onto several 44px lines. From sm the whole trail sits on one line. */}
        {up ? (
          <IntentLink
            href={up.href}
            className="inline-flex min-h-11 max-w-full items-center gap-1 text-sm text-muted-foreground underline-offset-4 hover:text-foreground hover:underline sm:hidden"
          >
            <CaretLeftIcon aria-hidden="true" className="size-3.5 shrink-0" />
            <span className="truncate">{up.name}</span>
          </IntentLink>
        ) : null}
        <ol className={cn("items-center gap-x-1 text-sm sm:flex sm:flex-nowrap", up ? "hidden" : "flex flex-nowrap")}>
          {trail.map((crumb, i) => {
            const current = endsAtPage && i === trail.length - 1;
            return (
              <li key={crumb.href} className={cn("flex items-center gap-1.5", current ? "min-w-0" : "shrink-0")}>
                {i > 0 ? <CaretRightIcon aria-hidden="true" className="size-3 text-muted-foreground" /> : null}{" "}
                {current ? (
                  <span
                    aria-current="page"
                    className="inline-flex min-h-11 min-w-0 max-w-[min(60ch,70vw)] items-center text-soft"
                  >
                    <span className="truncate">{crumb.name}</span>
                  </span>
                ) : (
                  <IntentLink
                    href={crumb.href}
                    className="inline-flex min-h-11 items-center text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
                  >
                    {crumb.name}
                  </IntentLink>
                )}
              </li>
            );
          })}
        </ol>
      </nav>{" "}
      {day ? (
        // On a phone the tag, or a clock, stands for the word, and a live page prints the time alone while the read is
        // from today, so the link up keeps its room beside it; screen readers still hear it all.
        <p className="inline-flex shrink-0 items-center gap-1 text-sm text-muted-foreground">
          {live ? <LiveTag at={readAt} className="mr-1" /> : <ClockIcon aria-hidden="true" className="size-3.5 sm:hidden" />}{" "}
          <span className="max-sm:sr-only">Updated</span>{" "}
          <time dateTime={updated!}>
            <span className={timeAlone || (live && easternDay(readAt!) !== updated) ? "sr-only sm:hidden" : "sm:hidden"}>{monthDay(updated!) ?? day}</span>{" "}
            <span className="hidden sm:inline">{day}</span>
          </time>
          {/* The time of the read, on the page's own day; a page whose day is another says when it was checked. */}
          {readAt ? (
            easternDay(readAt) === updated ? (
              <span className={timeAlone ? "sm:-ml-1" : "-ml-1"}>
                <span className={timeAlone ? "max-sm:sr-only" : undefined}>, </span>
                {clockLabel(readAt)}
              </span>
            ) : (
              <span className="sm:-ml-1">
                <span className="max-sm:sr-only">{`, checked ${checkedLabel(readAt)}`}</span>{" "}
                {live ? (
                  <span aria-hidden="true" className="sm:hidden">
                    {timeAlone ? clockLabel(readAt) : `${monthDay(easternDay(readAt))}, ${clockLabel(readAt)}`}
                  </span>
                ) : null}
              </span>
            )
          ) : null}
        </p>
      ) : null}
    </div>
  );
}

/**
 * The page as a WebPage with its `dateModified`, tied to the site's WebSite
 * and Organization nodes. Its address is the canonical one: the home page
 * without a trailing slash, as its canonical tag says.
 */
function PageDateSchema({ path, date }: { path: string; date: string }) {
  const url = path === "/" ? SITE_URL : `${SITE_URL}${path}`;
  return (
    <JsonLdScript
      schema={{
        "@context": "https://schema.org",
        "@type": "WebPage",
        "@id": `${url}#webpage`,
        url,
        dateModified: date,
        inLanguage: "en-US",
        isPartOf: { "@id": SCHEMA_IDS.website(SITE_URL) },
        publisher: { "@id": SCHEMA_IDS.organization(SITE_URL) },
      }}
    />
  );
}
