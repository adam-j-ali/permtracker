"use client";

import { Fragment, useEffect, useRef, useState } from "react";
import { useLinkStatus } from "next/link";

import { IntentLink } from "@/components/ui/intent-link";
import { usePathname } from "next/navigation";
import {
  AirplaneTiltIcon,
  GavelIcon,
  GlobeHemisphereWestIcon,
  StampIcon,
  GraduationCapIcon,
  BellRingingIcon,
  BuildingsIcon,
  CalendarDotsIcon,
  ChartPieSliceIcon,
  CaretRightIcon,
  CircleNotchIcon,
  CurrencyDollarIcon,
  FileTextIcon,
  IdentificationCardIcon,
  HouseIcon,
  MagnifyingGlassIcon,
  MegaphoneIcon,
  ScalesIcon,
  SealCheckIcon,
  SidebarSimpleIcon,
  type Icon,
} from "@phosphor-icons/react";

import { cn } from "@/lib/utils";
import { LinkPending } from "@/components/ui/pending-link";

import { StepNumber } from "@/components/layout/StepNumber";
import {
  HEADER_PAGES,
  MENU_BESIDE,
  MENU_ROAD,
  OVERVIEW,
  ROAD_STEP,
  groupPages as siteGroupPages,
  isDataPath,
  sectionForPath,
  type DataGroup,
} from "@/lib/siteMap";

/** The gap between the header and the phone handle under it. */
const HANDLE_GAP = "4px";

/** One row under a group: a page, or a section of the page above it (`nested`). */
interface RailRow {
  key: string;
  label: string;
  href: string;
  nested: boolean;
}

/**
 * The rows under a group, in the menu's order: the step's data pages, each followed by its own sections (an address
 * with a #, such as the PERM board's #today: one page, so one indent further in), then the step's calculators.
 * A section whose page isn't in the group keeps its place as a row of its own.
 */
function groupRows(g: DataGroup): RailRow[] {
  const { data, tools } = siteGroupPages(g);
  const row = (x: { key: string; label: string; href: string }, nested: boolean): RailRow => ({
    key: x.key,
    label: x.label,
    href: x.href,
    nested,
  });
  const base = (href: string) => href.split("#")[0] ?? href;
  const pageHrefs = new Set(data.filter((x) => !x.href.includes("#")).map((x) => x.href));
  const rows: RailRow[] = [];
  for (const x of data) {
    if (x.href.includes("#") && pageHrefs.has(base(x.href))) continue;
    rows.push(row(x, false));
    if (!x.href.includes("#")) {
      for (const y of data) if (y.href.includes("#") && base(y.href) === x.href) rows.push(row(y, true));
    }
  }
  return [...rows, ...tools.map((x) => row(x, false))];
}

/**
 * The data surface's navigation: index tabs bolted to the left edge.
 *
 * A rail rather than a top bar because the surface has about fifteen
 * destinations in groups, which a horizontal bar can only show as a second
 * row. It is attached to the screen edge (no left border, a negative margin
 * cancelling the shell's gutter) and each row is a tab, after the index tabs
 * on a case file.
 *
 * The current tab protrudes past the rail's border with its own hard shadow,
 * so "you are here" is a shape rather than a tint. Groups are disclosures (the
 * group's icon, its name in the heading face, how many pages it holds, and a
 * caret that turns); destinations are links (the reading face). Collapsed, the
 * rail is a strip of the group icons, and a group's square opens the rail at
 * that group. Motion is horizontal, toward the content, and is dropped under
 * `prefers-reduced-motion`.
 */

const RAIL_W = "17rem";
const RAIL_W_COLLAPSED = "3rem";

/**
 * One picture per group, on its heading and in the collapsed strip. Groups
 * only: 48 pages have no 48 pictures that tell them apart (a PERM case, a wage
 * request and an LCA would all be the same document), and an icon that doesn't
 * separate one row from the next is decoration. Typed by `DataGroup`, so a new
 * group without an icon fails the typecheck.
 */
export const GROUP_ICONS: Record<DataGroup, Icon> = {
  "Your case": MagnifyingGlassIcon,
  "Wage request": ScalesIcon,
  Recruitment: MegaphoneIcon,
  PERM: SealCheckIcon,
  "I-140": FileTextIcon,
  "Visa availability": CalendarDotsIcon,
  "I-485": StampIcon,
  Consulate: GlobeHemisphereWestIcon,
  "After the green card": IdentificationCardIcon,
  "Employers and firms": BuildingsIcon,
  Breakdowns: ChartPieSliceIcon,
  Wages: CurrencyDollarIcon,
  "Other visas": AirplaneTiltIcon,
  "Asylum, TPS and DACA": GavelIcon,
  "Students and OPT": GraduationCapIcon,
};

/** The groups in the menu's order: your case, the road's steps in order, then the groups beside the road. */
const RAIL_GROUPS: readonly DataGroup[] = ["Your case", ...MENU_ROAD, ...MENU_BESIDE];

/**
 * A step's second way: a consulate is step 6 as the I-485 is, so its row reads "or Consulate" under "6 I-485", as the
 * menu's one "I-485 or consulate" tile does, rather than a second row numbered 6 (Dec 2 2026).
 */
const OR_STEP: ReadonlySet<DataGroup> = new Set<DataGroup>(["Consulate"]);
const railName = (g: DataGroup) => (OR_STEP.has(g) ? `or ${g}` : g);

export function DataRail() {
  const pathname = usePathname();
  const found = sectionForPath(pathname);
  // The calculators index belongs to no step, so nothing in the rail is current there.
  const active = found && found.group !== "Calculators" ? { key: found.key as string, group: found.group } : null;
  const onOverview = pathname.replace(/\/+$/, "") === OVERVIEW.href;
  // The page that is the lookup already holds the case box, so a link there would open the page the reader is
  // on. The action stays pinned all the same (nothing a reader uses goes away to fix a flaw in it): on that page
  // it takes them to the box.
  const onLookup = pathname.replace(/\/+$/, "") === HEADER_PAGES.caseStatus.href;

  // Below `lg` the rail is a side panel that slides in from the same edge.
  const [panelOpen, setPanelOpen] = useState(false);
  // The panel's rows are drawn the first time it opens, then kept. The desktop
  // rail already carries every link in the page's HTML; drawing the phone copy
  // up front put about 45 KB of duplicate rows on every data page (Oct 28 2026).
  const [panelDrawn, setPanelDrawn] = useState(false);

  // Desktop starts open, and collapsing is a layout change, not an overlay.
  // The state isn't kept in a URL or cookie: reading either would make every
  // data page dynamic.
  const [railOpen, setRailOpen] = useState(true);

  const [open, setOpen] = useState<DataGroup | null>(active?.group ?? null);

  // The strip and the open rail replace each other, so whatever had focus is
  // gone after the click. This names the element to focus once the swap lands:
  // the opened group's heading, or the toggle that took the old one's place.
  const focusAfterToggle = useRef<string | null>(null);
  useEffect(() => {
    const id = focusAfterToggle.current;
    if (!id) return;
    focusAfterToggle.current = null;
    document.getElementById(id)?.focus();
  }, [railOpen]);

  // The rail is always pinned under the header at the screen's full height,
  // and only its list scrolls (Oct 16 2026: with Calculators open, 21 pages,
  // the rail used to stop being pinned and scroll away with the page). The
  // current page's row is brought into the list's view on arrival.
  const listRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const list = listRef.current;
    const row = list?.querySelector<HTMLElement>('[aria-current="page"]');
    if (!list || !row) return;
    const top = row.offsetTop - list.offsetTop;
    if (top < list.scrollTop || top + row.offsetHeight > list.scrollTop + list.clientHeight) {
      list.scrollTop = Math.max(0, top - list.clientHeight / 3);
    }
  }, [pathname, railOpen]);

  // Client-side navigation changes the pathname without remounting, so the
  // open group has to follow it. Without this, walking from Queue into
  // another group leaves the rail insisting you are still in Queue.
  useEffect(() => {
    const next = sectionForPath(pathname);
    if (next && next.group !== "Calculators") setOpen(next.group);
  }, [pathname]);

  // Arriving somewhere closes the drawer.
  useEffect(() => {
    setPanelOpen(false);
  }, [pathname]);

  // Escape closes the panel, and the body stops scrolling behind it. Both are
  // what a reader expects of anything that covers the page, and neither is
  // optional once the thing is an overlay rather than a block in the flow.
  useEffect(() => {
    if (!panelOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setPanelOpen(false);
    };
    document.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = prev;
    };
  }, [panelOpen]);

  // The panel shuts first: the page behind it can't scroll while it's open, so the box is reached once it has.
  const boxAfterPanel = useRef(false);
  useEffect(() => {
    if (panelOpen || !boxAfterPanel.current) return;
    boxAfterPanel.current = false;
    focusCaseBox();
  }, [panelOpen]);
  const toCaseBox = () => {
    if (!panelOpen) return focusCaseBox();
    boxAfterPanel.current = true;
    setPanelOpen(false);
  };

  if (!isDataPath(pathname)) return null;

  // Rendered twice, in the desktop rail and the phone panel, so every id
  // carries where it is: two elements with one id break `aria-controls`.
  const renderBody = (where: "rail" | "panel") => (
    <>
      <Tab
        href={OVERVIEW.href}
        label={OVERVIEW.label}
        current={onOverview}
        kind="home"
      />{" "}
      {RAIL_GROUPS.map((g) => {
        const isOpen = g === open;
        // The road's steps carry their number, as the menu draws them; the groups beside the road keep their icon.
        const step = ROAD_STEP[g];
        // The menu's two headings: the road's steps in order, then what sits beside the road.
        const heading = g === MENU_ROAD[0] ? "The road, step by step" : g === MENU_BESIDE[0] ? "Beside the road" : null;
        const items = groupRows(g);
        // A page's sections aren't pages: the count says how many pages the group holds.
        const pageCount = items.filter((r) => !r.nested).length;
        const holdsActive = active?.group === g;
        const GroupIcon = GROUP_ICONS[g];
        return (
          <Fragment key={g}>{" "}
            {heading ? <p className="rail-label">{heading}</p> : null}{" "}
            <div>
              <button
                type="button"
                id={`${where}-head-${slug(g)}`}
                // The spoken name says what the bare number means; it keeps
                // the visible words, so voice control still finds it.
                aria-label={`${step ? `Step ${step}: ` : ""}${railName(g)}, ${pageCount} pages`}
                aria-expanded={isOpen}
                aria-controls={`${where}-${slug(g)}`}
                onClick={() => setOpen(isOpen ? null : g)}
                className={cn(
                  // `group/tab` stays because a child targets it; the rest
                  // is the `rail-tab` class in globals.css.
                  "group/tab rail-tab",
                  isOpen ? "text-foreground" : "text-foreground/65",
                )}
              >
                {/* The spine: four pixels of lime marking the group that holds
                    the current page, shown only while the group is shut. Open,
                    the lit leaf below already says it, and a second strip of
                    lime above it reads as a leak. */}
                <span
                  aria-hidden="true"
                  className={cn(
                    "absolute inset-y-0 left-0 w-1 transition-colors duration-150",
                    holdsActive && !isOpen
                      ? "bg-primary"
                      : "bg-transparent group-hover/tab:bg-border",
                  )}
                />
                {/* The rail-marker box Overview's house sits in, so the group
                    names line up with "Overview" above them. */}
                {/* Blue marks the group (information; lime stays the page you're on). */}
                {step && !OR_STEP.has(g) ? (
                  <StepNumber n={step} />
                ) : step ? (
                  <span aria-hidden="true" className="rail-marker rail-marker-wide" />
                ) : (
                  <span aria-hidden="true" className="rail-marker rail-marker-wide">
                    <GroupIcon className="size-3.5 text-data-info-ink" weight="bold" />
                  </span>
                )}{" "}
                <span className="flex-1">{railName(g)}</span>{" "}
                {/* How many pages are inside, before it opens. */}
                <span aria-hidden="true" className="font-mono text-sm font-medium tabular-nums text-muted-foreground">
                  {pageCount}
                </span>{" "}
                <CaretRightIcon
                  className={cn(
                    "size-3.5 shrink-0 transition-transform duration-200 ease-out",
                    "motion-reduce:transition-none",
                    isOpen && "rotate-90",
                  )}
                  weight="bold"
                  aria-hidden="true"
                />
              </button>{" "}
              {/* The height animation. `grid-template-rows` 0fr to 1fr is the
                  one technique that transitions to content height without a
                  measured pixel value - and it only collapses if the child
                  carries BOTH `min-h-0` and `overflow-hidden`, which is the
                  documented trap. `inert` takes the links out of the tab order
                  while closed; `hidden` would defeat the transition. */}
              <div
                id={`${where}-${slug(g)}`}
                className={cn(
                  "grid transition-[grid-template-rows] duration-200 ease-out",
                    "motion-reduce:transition-none",
                  isOpen ? "grid-rows-[1fr]" : "grid-rows-[0fr]",
                )}
              >
                <ul
                  // Wider than the rail by the tab's reach plus its shadow
                  // (14 + 2 = 16px). `overflow-hidden`, which makes the `0fr`
                  // collapse reach zero, also clips sideways, so without this
                  // the current leaf's fill and shadow would be cut at the
                  // rail's edge. Each leaf's margin decides where it stops.
                  className={cn(
                    "min-h-0 w-[calc(100%+16px)] overflow-hidden",
                    // Only while open: `overflow` clips at the padding box, so
                    // bottom padding on a collapsed group would show 2px of the
                    // current tab's lime.
                    isOpen && "pb-[2px]",
                  )}
                  inert={!isOpen}
                >
                  {items.map((s) => (
                    <Fragment key={s.key}>{" "}
                      <li>
                        <Tab
                          href={s.href}
                          label={s.label}
                          current={active?.key === s.key}
                          kind="leaf"
                          nested={s.nested}
                        />
                      </li>
                    </Fragment>
                  ))}
                </ul>
              </div>
            </div>
          </Fragment>
        );
      })}
    </>
  );

  return (
    <>
      {/* Desktop: a column with one right border that stretches to the
          content's height, so the rail reads as part of the page's structure.
          The nav inside is sticky. No background (a card tint in dark mode is a
          faint grey box), and no `overflow-y`: setting one axis to `auto` makes
          the other `auto` too, which would clip the protruding tab. */}
      <div
        className={cn(
          "-ml-4 hidden bg-sage sm:-ml-6 lg:block lg:shrink-0 lg:self-stretch",
          // Open or collapsed, the rail has an edge: collapsed, it's the strip
          // of group squares, and the toggle tab sits on this border.
          "lg:border-r-2 lg:border-border",
          // Collapsing changes this column's width; the content beside it is
          // `lg:flex-1` and takes the space back. No overlay, no scrim.
          "transition-[width] duration-200 ease-out motion-reduce:transition-none",
        )}
        style={{ width: railOpen ? RAIL_W : RAIL_W_COLLAPSED }}
      >
        {/* Pinned at the column's own top (the same offset `main` pads by), so
            the rail never drifts on the first pixels of scroll, and exactly as
            tall as the screen under the header: the list scrolls inside it and
            the footer stays at its foot. */}
        <nav
          aria-label="Data sections"
          className="sticky flex flex-col py-2 lg:py-1"
          style={{
            top: "calc(var(--site-header-h) + var(--security-banner-h, 0px))",
            height: "calc(100dvh - var(--site-header-h) - var(--security-banner-h, 0px))",
          }}
        >
          {railOpen ? (
            <>
              {/* The collapse control: a plain icon button in the rail's top
                  right corner, inside the rail. It used to hang off the
                  rail's border as a tab, which notched the bar above it and
                  sat on the page's first line (Oct 11 2026). */}
              <button
                type="button"
                id="rail-collapse"
                aria-expanded={true}
                aria-controls="data-rail-desktop"
                title="Hide the data sections"
                onClick={() => {
                  focusAfterToggle.current = "rail-expand";
                  setRailOpen(false);
                }}
                className={cn(
                  // `-mt-1` takes the nav's 4px top padding, so the 44px button costs
                  // the rail only 40px.
                  "-mt-1 flex size-11 shrink-0 items-center justify-center self-end text-foreground/65",
                  "transition-colors duration-150 hover:bg-rail-hover hover:text-foreground",
                  "focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary",
                  "motion-reduce:transition-none",
                )}
              >
                <span className="sr-only">Collapse data sections</span>
                <SidebarSimpleIcon className="size-5" weight="bold" aria-hidden="true" />
              </button>
              <div id="data-rail-desktop" className="flex min-h-0 flex-1 flex-col">
                {/* The scroll box is 24px wider than the rail, so the current
                    page's tab, which crosses the rail's edge by up to 20px plus its shadow, is
                    inside it and never clipped; the content keeps the rail's
                    width. Because the box is wider than the rail, a native
                    scrollbar lands ~24px out in the gap, detached from the
                    spine and wonky (Oct 29 2026), so it's hidden: the list
                    still scrolls by wheel and trackpad, which is how a short
                    nav spine is scrolled. */}
                <div
                  ref={listRef}
                  className="min-h-0 flex-1 overflow-y-auto overflow-x-hidden overscroll-contain [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
                  style={{ width: "calc(100% + 24px)" }}
                >
                  <div style={{ width: "calc(100% - 24px)" }}>{renderBody("rail")}</div>
                </div>
                <RailFooter toBox={onLookup ? toCaseBox : undefined} />
              </div>
            </>
          ) : (
            /* Collapsed, a strip: the same edge tab that collapsed it, pointing
               into the page, then Overview and one square per group, the group
               holding this page lit. A group's square opens the rail with that
               group open, so the strip is a way in, not only a way back. */
            <div className="flex flex-col items-stretch">
              <button
                type="button"
                id="rail-expand"
                aria-expanded={false}
                aria-controls="data-rail-desktop"
                title="Show the data sections"
                onClick={() => {
                  focusAfterToggle.current = "rail-collapse";
                  setRailOpen(true);
                }}
                className="rail-square text-foreground/65 hover:bg-rail-hover hover:text-foreground"
              >
                <span className="sr-only">Expand data sections</span>
                <SidebarSimpleIcon className="size-5" weight="bold" aria-hidden="true" />
              </button>{" "}
              <IntentLink
                href={OVERVIEW.href}
                aria-label={OVERVIEW.label}
                title={OVERVIEW.label}
                aria-current={onOverview ? "page" : undefined}
                className={cn("rail-square", onOverview ? "bg-primary text-black" : "text-primary hover:bg-rail-hover")}
              >
                <HouseIcon className="size-4" weight="fill" aria-hidden="true" />
              </IntentLink>{" "}
              {RAIL_GROUPS.map((g) => {
                const GroupIcon = GROUP_ICONS[g];
                const here = active?.group === g;
                const step = ROAD_STEP[g];
                return (
                  <Fragment key={g}>{" "}
                    <button
                      type="button"
                      aria-label={`${step ? `Step ${step}: ` : ""}${g}${here ? " (this page's group)" : ""}`}
                      title={g}
                      onClick={() => {
                        focusAfterToggle.current = `rail-head-${slug(g)}`;
                        setOpen(g);
                        setRailOpen(true);
                      }}
                      className={cn("rail-square", here ? "bg-primary text-black" : "text-data-info-ink hover:bg-rail-hover")}
                    >
                      {step && !OR_STEP.has(g) ? (
                        <span aria-hidden="true" className="font-mono text-sm font-bold">
                          {step}
                        </span>
                      ) : (
                        <GroupIcon className="size-4" weight="bold" aria-hidden="true" />
                      )}
                    </button>
                  </Fragment>
                );
              })}
            </div>
          )}
        </nav>
      </div>

      {/* Below lg: the same side panel, pulled out by a tab on the screen edge.
          The handle is the caret alone, in the gap under the header; a version
          carrying the section name was tall enough to cover the page's heading.
          The panel names the section once it's open.
          IT STAYS ON THE SCREEN, shut or open. As a 44px square it floated over
          the text, and each line that passed under it lost its first letters
          (390 wide, Nov 10 2026). Letting it scroll away with the page fixed that
          and lost the tab, which the owner missed the next day. So it's fixed,
          and on a phone it's 14px wide with its 2px shadow, so it ends where a line's first letter starts: the
          shell's 16px, which is all the margin a page has there. From
          640px those margins are 48px and the tab is the full square. */}
      <button
        type="button"
        aria-expanded={panelOpen}
        aria-controls="data-rail-panel"
        onClick={() => {
          setPanelDrawn(true);
          setPanelOpen((v) => !v);
        }}
        // Under the header's measured height, not a constant: it shrinks on scroll.
        style={{ top: `calc(var(--site-header-h, 4.5rem) + ${HANDLE_GAP})` }}
        className={cn(
          // `z-[41]`: above the panel (40), below the header (45), so the
          // header's phone menu covers it. At equal z-index the panel (rendered
          // later) would paint its border over the handle.
          "fixed left-[env(safe-area-inset-left,0px)] z-[41] flex h-11 w-3.5 items-center justify-center sm:w-11",
          // The rest of a 44px target on a phone: 30px beside the tab that takes a tap and draws nothing.
          "after:absolute after:inset-y-0 after:left-full after:w-[30px] after:content-[''] sm:after:hidden",
          "border-y-2 border-r-2 border-border bg-background shadow-hard-sm",
          "transition-transform duration-200 ease-out motion-reduce:transition-none",
          "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary",
          "lg:hidden",
          // Open, it lands 2px short of the panel's right edge so it sits on
          // that border and the outlines join. It doesn't move vertically: the
          // drawer reserves `pt-[52px]` so the handle sits beside empty panel.
          panelOpen && "translate-x-[calc(17rem-2px)]",
        )}
      >
        <span className="sr-only">
          {panelOpen ? "Close data sections" : "Open data sections"}
        </span>
        <CaretRightIcon
          className={cn(
            "size-3 shrink-0 text-primary transition-transform duration-200 ease-out sm:size-4",
                    "motion-reduce:transition-none",
            panelOpen && "rotate-180",
          )}
          weight="bold"
          aria-hidden="true"
        />{" "}
      </button>

      {/* The scrim. It is what makes the panel dismissible by tapping away,
          which is the gesture people actually use, and it is `aria-hidden`
          because Escape and the handle are the accessible affordances. */}
      {panelOpen ? (
        <div
          aria-hidden="true"
          onClick={() => setPanelOpen(false)}
          className="fixed inset-0 z-30 bg-black/50 lg:hidden"
        />
      ) : null}

      <nav
        id="data-rail-panel"
        aria-label="Data sections"
        style={{ top: "var(--site-header-h, 4.5rem)" }}
        aria-hidden={!panelOpen}
        inert={!panelOpen}
        className={cn(
          // Below the header (`z-[45]`), starting at its bottom edge, so the
          // header and its menu are always on top and nothing overlaps.
          //
          // Here the current tab runs the panel's full width: the panel
          // scrolls, and a scrolling box can't let a tab protrude (one axis
          // `auto` makes the other `auto`), so its negative margin is zeroed.
          // The protrusion stays a desktop move.
          "fixed bottom-0 left-0 z-40 flex w-[calc(17rem_+_env(safe-area-inset-left,0px))] flex-col overflow-y-auto border-r-2 border-border bg-sage pb-[calc(1rem_+_env(safe-area-inset-bottom,0px))] pl-[env(safe-area-inset-left,0px)] pt-[52px] [&_[aria-current=page]]:mr-0 [&_ul]:w-full",
          "transition-transform duration-200 ease-out motion-reduce:transition-none",
          "lg:hidden",
          panelOpen ? "translate-x-0" : "-translate-x-full",
        )}
      >
        {panelDrawn ? (
          <>
            {renderBody("panel")}
            <RailFooter toBox={onLookup ? toCaseBox : undefined} />
          </>
        ) : null}
      </nav>
    </>
  );
}

/**
 * The state marker at the head of a tab, and the one place the rail says it is
 * working.
 *
 * It reads `useLinkStatus`, so it sits inside the link: Next publishes the
 * pending state through a context the `<Link>` renders. That clears on commit,
 * failure and supersede alike, so a click that goes nowhere can't leave a row
 * spinning.
 *
 * The marker BOX never changes size, so a row does not jump when a navigation
 * turns out to be slow: the spinner replaces the glyph in place. It rotates,
 * it does not pulse, and `motion-reduce` stops the rotation.
 */
function TabMarker({ current, kind }: { current: boolean; kind: "home" | "leaf" }) {
  const { pending } = useLinkStatus();
  return (
    <span
      aria-hidden="true"
      className={cn(
        "rail-marker",
        // Overview's marker is as wide as a step's number, so "Data" starts where every group's name does.
        kind === "home" && "rail-marker-wide",
        current ? "text-black" : kind === "home" ? "text-primary" : "text-transparent",
        // A leaf's marker is transparent until it is the current page. While a
        // navigation is running it has to be visible or there is no signal at
        // all, which is the whole point of the row.
        pending && !current && "text-foreground",
      )}
    >
      {pending ? (
        <CircleNotchIcon className="size-3.5 animate-spin motion-reduce:animate-none" weight="bold" />
      ) : kind === "home" ? (
        // Overview alone gets a real glyph. It is the section's front page
        // rather than a page inside it, and a house says that in the place
        // where every other row carries only a state marker.
        <HouseIcon className="size-3.5" weight="fill" />
      ) : (
        // A square, not a dot: the site's marker vocabulary is square.
        <span className="size-1.5 bg-current" />
      )}
    </span>
  );
}

/**
 * One tab. A destination, not a container.
 *
 * `kind` is the type distinction made visible: `home` is the section's own
 * front page and takes the heading face; `leaf` is a page inside a group and
 * takes the reading face, indented under the group it belongs to.
 *
 * The pending state is why this is not a bare link. A data page can take a
 * moment, and without a signal the rail looks dead and gets clicked twice.
 */
function Tab({
  href,
  label,
  current,
  kind,
  nested = false,
}: {
  href: string;
  label: string;
  current: boolean;
  kind: "home" | "leaf";
  /** A section of the page above it: one indent further in, in the lighter weight. */
  nested?: boolean;
}) {
  return (
    <IntentLink
      href={href}
      aria-current={current ? "page" : undefined}
      className={cn(
        // `rail-row` (globals.css) carries the layout, transition, focus ring
        // and reduced-motion opt-out as one class; this row renders about 30
        // times on every data page.
        "rail-row",
        // Size is the hierarchy: Overview is the parent of every group, so it
        // takes a larger type step and a taller row; leaves keep the indent.
        kind === "home" ? "min-h-11 pl-4 text-base" : current && "pl-9 text-sm",
        // Where the row stops. A leaf sits in a clip box 16px wider than the
        // rail (its shadow would be cut otherwise), so 16px of margin brings
        // every row, the current one too, back to the rail's own border. The
        // current tab used to reach 12px past it, and Overview 20px: on a
        // wide screen it read as the rail spilling into the page (Dec 3 2026).
        kind === "leaf" && current && "mr-[16px]",
        current
          ? // The tab, the same shape wherever it sits: from the screen edge to
            // the rail's border, with the shadow. Black on lime is 9.83:1.
            // The label keeps its sibling's indent, so a selected leaf still
            // reads as inside its group.
            "bg-primary pr-4 font-heading font-bold text-black shadow-hard-sm"
          : kind === "home"
            ? "text-foreground/75 motion-safe:hover:translate-x-[3px] hover:bg-rail-hover hover:text-foreground hover:shadow-[inset_3px_0_0_var(--primary)] font-heading font-bold"
            : // An unselected leaf, the row repeated about 110 times a page: one class (globals.css).
              cn("rail-leaf", nested && "rail-sub"),
      )}
    >
      {kind === "leaf" && !current ? (
        // The connector: a short rule tying the leaf back to the group above
        // it, so an indented row reads as belonging rather than merely being
        // pushed over. The current tab has no indent to explain, and drawing
        // it there would put a rule through the middle of a solid block.
        <span
          aria-hidden="true"
          className="rail-guide"
        />
      ) : null}
      <TabMarker current={current} kind={kind} />{" "}
      {/* A long name takes a second line: cut off, two entries read "Green card timeline and pl…". */}
      <span className="min-w-0 flex-1 leading-tight">{label}</span>
    </IntentLink>
  );
}

/**
 * What sits under the last section: the lookup, pinned to the foot of the rail.
 *
 * It stays at the foot of the rail, which is exactly as tall as the screen
 * under the header; the list above it scrolls inside the rail when an open
 * group runs longer than the screen (Calculators holds 21 pages).
 *
 * IT IS THE ACTION, NOT ANOTHER LINK. Every figure on these pages is an
 * aggregate, and the question underneath every aggregate is "where does that
 * leave me". It repeats a destination that also appears under Case tools,
 * and that is fine: a list entry and a call to action are different things
 * doing different jobs.
 *
 * ON THE LOOKUP'S OWN PAGE IT IS A BUTTON. A link there opens the page the reader is on, so `toBox` moves them to
 * the page's case box instead.
 */
function RailFooter({ toBox }: { toBox?: () => void }) {
  const look = cn(
    "mt-2.5 flex min-h-11 w-full items-center justify-center gap-2 border-2 border-black bg-primary px-3 lg:mt-2",
    "font-heading text-sm font-bold text-black shadow-hard-sm",
    "transition-transform duration-150 ease-out motion-safe:hover:-translate-y-[1px] motion-safe:active:translate-y-0",
    "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary",
    "motion-reduce:transition-none",
  );
  return (
    <div className="mt-auto border-t-2 border-border px-4 pb-2 pt-3 lg:pb-1 lg:pt-2">
      <p className="flex items-center gap-2 font-heading text-sm font-bold text-foreground">
        <BellRingingIcon className="size-4 text-primary-text" weight="fill" aria-hidden="true" />
        Waiting on a case?
      </p>{" "}
      {/* The sentence shows only in the touch drawer, which scrolls; on the
          desktop rail the label and button say enough in less height. */}
      <p className="mt-1 text-sm leading-snug text-soft lg:hidden">
        Any case or receipt number: where it stands, when it&apos;ll likely move, and an email when it does.
      </p>{" "}
      {toBox ? (
        <button type="button" onClick={toBox} className={look}>
          Check my case
        </button>
      ) : (
        <IntentLink href="/#wheres-my-case" className={look}>
          {/* The homepage's one box takes any number (a PERM case, a wage request, an LCA, a USCIS receipt) or a
              name, so the button never sends someone holding a receipt to the PERM lookup. */}
          <LinkPending />
          Check my case
        </IntentLink>
      )}
    </div>
  );
}

/** Put the reader in the page's own case box: focus it, and bring it to the middle of the screen. */
function focusCaseBox() {
  const box = document.querySelector<HTMLInputElement>('main input[name="case"]');
  if (!box) return;
  box.focus({ preventScroll: true });
  const still = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
  box.scrollIntoView?.({ block: "center", behavior: still ? "auto" : "smooth" });
}

function slug(g: string): string {
  return g.toLowerCase().replace(/[^a-z0-9]+/g, "-");
}
