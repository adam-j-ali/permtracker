"use client";

import { useEffect, useRef } from "react";
import { usePathname } from "next/navigation";
import { CalculatorIcon } from "@phosphor-icons/react";

import { IntentLink } from "@/components/ui/intent-link";
import { ROAD_STEP, ROAD_STEPS, groupPages, sectionForPath, type DataNavSection } from "@/lib/siteMap";
import { cn } from "@/lib/utils";

/**
 * A data page's own step, under the trail: the step's number on the road and its name, then the step's pages, the one
 * open marked. It replaced the 82-link data rail (U1, Dec 1 2026): a page shows the few pages beside it, and the
 * header's Menu holds the rest of the road.
 *
 * Built from the page's address (lib/siteMap.ts), so a page added to a group gets it by living at its URL. A calculator
 * with no group of its own, and the Data hub, show none.
 *
 * On a phone the row scrolls sideways, the open page brought into view; wider, it wraps.
 */
export function SectionMenu({ className }: { className?: string }) {
  const pathname = usePathname();
  const row = useRef<HTMLDivElement>(null);
  // On a phone the row scrolls: the open page is brought into the row's view, the page itself never moved.
  useEffect(() => {
    const box = row.current;
    const tab = box?.querySelector<HTMLElement>("[data-open]");
    if (!box || !tab || box.scrollWidth <= box.clientWidth) return;
    // Only when the open page would sit past the row's right edge: the step's name stays in view otherwise.
    const end = tab.offsetLeft - box.offsetLeft + tab.offsetWidth;
    if (end > box.clientWidth) box.scrollLeft = end - box.clientWidth + 32;
  }, [pathname]);
  const section = sectionForPath(pathname);
  if (!section || section.group === "Calculators") return null;
  const group = section.group;
  const step = ROAD_STEP[group];
  const { data, tools } = groupPages(group);
  const pages = [...data, ...tools];
  if (pages.length < 2) return null;
  const path = pathname.split(/[?#]/)[0]!.replace(/\/+$/, "") || "/";

  return (
    <nav aria-label={`${group}: this step's pages`} className={cn("print:hidden", className)} data-section-menu={section.key}>
      {/* One row: the step's name, then its pages. On a phone the row scrolls sideways; wider, it wraps. */}
      <div
        ref={row}
        // `relative`: the screen reader's words (sr-only, absolutely placed) stay inside the row that scrolls; without it
        // they sat at their place in the long row, past the phone's edge, and widened the page.
        className="relative flex min-w-0 snap-x items-stretch overflow-x-auto border-b border-border [scrollbar-width:none] sm:overflow-visible [&::-webkit-scrollbar]:hidden"
      >
        <p className="flex shrink-0 items-center gap-2 pr-3 font-heading text-base font-bold">
          {step ? (
            <span aria-hidden="true" className="inline-grid size-6 place-items-center bg-foreground font-mono text-sm font-bold text-background">
              {step}
            </span>
          ) : null}{" "}
          <span>
            {group}
            {step ? <span className="sr-only">, step {step} of {ROAD_STEPS}</span> : null}
          </span>
        </p>{" "}
        <ul className="flex min-w-0 sm:flex-wrap">
          {pages.map((p) => (
            <li key={p.href} className="-mb-px shrink-0 snap-start">
              <Tab page={p} here={path === p.href} inside={path !== p.href && path.startsWith(`${p.href}/`)} />{" "}
            </li>
          ))}
        </ul>
      </div>
    </nav>
  );
}

/** One page of the step: the open one (or the one a detail page sits under) takes the green rule the header uses. */
function Tab({ page, here, inside }: { page: DataNavSection; here: boolean; inside: boolean }) {
  return (
    <IntentLink
      href={page.href}
      aria-current={here ? "page" : undefined}
      data-open={here || inside ? "" : undefined}
      className={cn(
        "flex min-h-11 items-center gap-1.5 whitespace-nowrap border-b-2 px-3 text-[15px] transition-colors motion-reduce:transition-none",
        here || inside ? "border-primary-text font-semibold text-foreground" : "border-transparent text-soft hover:border-input hover:text-foreground",
      )}
    >
      {page.tool ? <CalculatorIcon aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" /> : null}
      {page.name}
      {page.tool ? <span className="sr-only"> (calculator)</span> : null}
    </IntentLink>
  );
}
