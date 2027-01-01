"use client";

/**
 * The public site's header: one 64px bar, black in both themes, on every public page (Oct 14 2026; slimmed to the
 * top tasks and one search box on Dec 1 2026, U1 stage 5).
 *
 *   PERM Tracker | [ Case number, name or date ] Case status · Wage requests · PERM backlog · USCIS and visas · Employers · For professionals | Sign in (My account once signed in) | Menu
 *
 * The box takes whatever a person has (SiteSearch, src/lib/universalQuery.ts): a case number or a receipt opens its
 * record, a name offers its matches, a month or a day opens its filings, other words search every case. The five
 * links are the questions asked most (the demand study, Dec 1 2026). Menu opens every page in the road's order:
 * the reader's own case, the seven steps numbered, the groups beside the road, then Learn.
 *
 * No Sign up in the header (owner, Oct 27 2026). The For professionals page, in the menu and the footer, carries its own.
 *
 * The menu is drawn only while it's open. It used to sit in every page's HTML, closed, about 100 links that weighed
 * on every page; the footer and the hub pages (/today, /tools, /after-perm) carry the whole site for search engines.
 * The bar never changes height and nothing in it moves on scroll.
 */

import * as React from "react";
import { useLinkStatus } from "next/link";
import { usePathname } from "next/navigation";
import { CaretLeftIcon, CaretRightIcon, CircleNotchIcon, GearSixIcon, ListIcon, XIcon } from "@phosphor-icons/react";
import { StepNumber } from "@/components/layout/StepNumber";

import { IntentLink } from "@/components/ui/intent-link";
import { SiteSearch } from "@/components/search/SiteSearch";
import { LogoMark } from "./LogoMark";
import {
  APP_PAGE,
  DATA_MENU_FOOTER,
  EMAIL_PREFERENCES,
  FOR_PROFESSIONALS,
  HEADER_PAGES,
  LEARN_PAGES,
  MENU_BESIDE,
  MENU_EXTRA,
  MENU_ROAD,
  ROAD_STEP,
  menuGroupPages,
  isDataPath,
  sectionForPath,
  type DataGroup,
  type SitePage,
} from "@/lib/siteMap";
import { isArticlePath } from "@/lib/breadcrumbNames";
import { hasSignedInMark } from "@/lib/search/ownNumbers";
import { keepWhole } from "@/components/ui/keep-whole";
import { cn } from "@/lib/utils";

const BAR_PAGES: readonly SitePage[] = Object.values(HEADER_PAGES);

/** Whether a path is the bar link's page or one under it (a month under the backlog, an employer under Employers). */
function under(path: string, href: string): boolean {
  return path === href || path.startsWith(`${href}/`);
}

const noSubscribe = () => () => {};

/**
 * The account button: "Sign in", or "My account" in a browser whose reader is signed in. Public pages are the same for
 * everyone and carry no session, so the server draws "Sign in" and the browser puts it right from the mark the app
 * leaves (removed on sign-out). A session that has since ended meets the sign-in page and comes back.
 */
function useAccountLink(): { href: string; name: string } {
  const signedIn = React.useSyncExternalStore(noSubscribe, hasSignedInMark, () => false);
  return signedIn ? { href: "/dashboard", name: "My account" } : { href: "/login", name: "Sign in" };
}

function isLearnPath(path: string): boolean {
  return LEARN_PAGES.some((p) => path === p.href) || isArticlePath(path);
}

/**
 * The header's loading state (Oct 15 2026: a click on a slow page gave no sign it had been heard). It reads
 * `useLinkStatus`, so it must sit inside the link; it clears on commit, failure or a newer click. In the bar it sits in
 * the link's right padding, so nothing shifts; on the Sign in button it covers the label; in a menu row it sits at the
 * row's end. Reduced motion holds it still.
 */
function LinkPending({ kind }: { kind: "bar" | "button" | "row" }) {
  const { pending } = useLinkStatus();
  if (!pending) return null;
  const spin = "animate-spin text-primary-text motion-reduce:animate-none";
  if (kind === "bar") {
    return <CircleNotchIcon aria-label="Loading" weight="bold" className={cn("absolute -right-1.5 top-1/2 size-3.5 -translate-y-1/2", spin)} />;
  }
  if (kind === "button") {
    return (
      <span className="absolute inset-0 grid place-items-center bg-card">
        <CircleNotchIcon aria-label="Loading" weight="bold" className={cn("size-4", spin)} />
      </span>
    );
  }
  return <CircleNotchIcon aria-label="Loading" weight="bold" className={cn("ml-auto size-4 shrink-0", spin)} />;
}

/**
 * A link in the bar: the current page (or one under it) marked by a green rule under it, at the same weight as the
 * rest, so the bar's links hold their places from page to page.
 */
function BarLink({ page, current }: { page: SitePage; current: boolean }) {
  return (
    <IntentLink
      href={page.href}
      aria-current={current ? "page" : undefined}
      className={cn(
        "relative flex h-11 items-center whitespace-nowrap border-b-2 px-2 text-[15px] transition-colors",
        current ? "border-primary-text text-foreground" : "border-transparent text-soft hover:text-foreground",
      )}
    >
      <span className={current ? undefined : "hover-underline"}>{page.name}</span>
      <LinkPending kind="bar" />
    </IntentLink>
  );
}

/** A page in the menu. A calculator says so in a quiet word after its name, so a reader knows it asks for their dates. */
function MenuLink({ page, pathname, onPick, big = false }: { page: SitePage; pathname: string; onPick: () => void; big?: boolean }) {
  const here = pathname === page.href;
  return (
    <IntentLink
      href={page.href}
      onClick={onPick}
      aria-current={here ? "page" : undefined}
      className={cn(
        "relative flex min-h-11 items-center gap-2 py-1 pr-1 leading-snug transition-colors hover:text-foreground hover:underline",
        // The phone menu's top rows sit flush with its folds; the lime edge of the page you're on moves the words in.
        big ? "min-h-12 text-lg font-semibold text-foreground" : "pl-3 text-[15px] lg:pointer-fine:min-h-9",
        big && here && "pl-3",
        here
          ? "font-semibold text-foreground before:absolute before:inset-y-1.5 before:left-0 before:w-1 before:bg-primary before:content-['']"
          : !big && "text-soft",
      )}
    >
      {keepWhole(page.name)}
      <LinkPending kind="row" />
    </IntentLink>
  );
}


/** A group's pages as a list, the calculators under their own quiet label. */
function GroupList({ group, pathname, onPick }: { group: DataGroup; pathname: string; onPick: () => void }) {
  const { data, tools } = menuGroupPages(group);
  return (
    <>
      <ul>
        {data.map((p) => (
          <li key={p.href}>
            <MenuLink page={p} pathname={pathname} onPick={onPick} />{" "}
          </li>
        ))}
      </ul>
      {tools.length > 0 ? (
        <>
          <p className="mt-1 pl-3 text-sm text-muted-foreground">Calculators</p>{" "}
          <ul>
            {tools.map((p) => (
              <li key={p.href}>
                <MenuLink page={p} pathname={pathname} onPick={onPick} />{" "}
              </li>
            ))}
          </ul>
        </>
      ) : null}
    </>
  );
}

/**
 * One row of the menu: the reader's case, a step of the road, a group beside it, or Learn. The I-485 and a consulate are
 * one row, step 6, because a case takes one or the other (Dec 2 2026: two rows both numbered 6 read as a mistake).
 */
interface MenuRow {
  id: string;
  name: string;
  step?: number;
  groups: readonly DataGroup[];
  learn?: boolean;
}

const rowId = (name: string) => `menu-${name.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`;

const ROAD_ROWS: readonly MenuRow[] = [
  { id: rowId("Your case"), name: "Your case", groups: ["Your case"] },
  ...MENU_ROAD.filter((g) => g !== "Consular processing").map((g): MenuRow =>
    g === "I-485"
      ? { id: rowId("I-485 or consular processing"), name: "I-485 or consular processing", step: ROAD_STEP["I-485"], groups: ["I-485", "Consular processing"] }
      : { id: rowId(g), name: g, step: ROAD_STEP[g], groups: [g] },
  ),
];
const BESIDE_ROWS: readonly MenuRow[] = MENU_BESIDE.map((g) => ({ id: rowId(g), name: g, groups: [g] }));
const LEARN_ROW: MenuRow = { id: rowId("Learn"), name: "Learn", groups: [], learn: true };
const ALL_ROWS: readonly MenuRow[] = [...ROAD_ROWS, ...BESIDE_ROWS, LEARN_ROW];

/** Whether a row holds the page you're on. */
function rowHolds(row: MenuRow, pathname: string): boolean {
  if (row.learn) return isLearnPath(pathname);
  const section = sectionForPath(pathname);
  return section !== null && (row.groups as readonly string[]).includes(section.group);
}

/** A row's name, with its step number on the road when it has one. */
function RowName({ row }: { row: MenuRow }) {
  return (
    <>
      {row.step ? <StepNumber n={row.step} /> : null}{" "}
      <span>
        {row.step ? <span className="sr-only">Step {row.step}: </span> : null}
        {keepWhole(row.name)}
      </span>
    </>
  );
}

/** A row's pages: each group under its own name when the row holds two (the I-485, then a consulate). */
function RowPages({ row, pathname, onPick }: { row: MenuRow; pathname: string; onPick: () => void }) {
  if (row.learn) {
    return (
      <ul>
        {LEARN_PAGES.map((p) => (
          <li key={p.href}>
            <MenuLink page={p} pathname={pathname} onPick={onPick} />{" "}
          </li>
        ))}
      </ul>
    );
  }
  return (
    <>
      {row.groups.map((g) => (
        <div key={g} className="mb-4 break-inside-avoid">
          {row.groups.length > 1 ? <p className="pl-3 font-heading text-base font-bold text-foreground">{keepWhole(g)}</p> : null}{" "}
          <GroupList group={g} pathname={pathname} onPick={onPick} />
        </div>
      ))}
    </>
  );
}

/** The menu's last row: the hubs, the open files and the app. */
function MenuFoot({ pathname, onPick, pages }: { pathname: string; onPick: () => void; pages: readonly SitePage[] }) {
  return (
    <ul className="flex flex-wrap gap-x-8 border-t-2 border-border pt-2">
      {pages.map((p) => (
        <li key={p.href}>
          <MenuLink page={p} pathname={pathname} onPick={onPick} />{" "}
        </li>
      ))}
    </ul>
  );
}

/**
 * The wide screen's menu (Dec 2 2026: every page at once ran past the screen): every part of the site down the left in
 * the road's order, and the pages of the one you point at or pick on the right. It opens on the part holding the page
 * you're on. Enter on a part moves into its pages.
 */
function WideMenu({ pathname, onPick }: { pathname: string; onPick: () => void }) {
  const [shown, setShown] = React.useState(() => (ALL_ROWS.find((r) => rowHolds(r, pathname)) ?? ROAD_ROWS[0]!).id);
  const row = ALL_ROWS.find((r) => r.id === shown) ?? ROAD_ROWS[0]!;
  const panel = React.useRef<HTMLDivElement>(null);
  const hover = React.useRef<number | undefined>(undefined);
  React.useEffect(() => () => window.clearTimeout(hover.current), []);
  const choose = (id: string, intoPages: boolean) => {
    setShown(id);
    if (intoPages) window.setTimeout(() => panel.current?.querySelector<HTMLElement>("a[href]")?.focus(), 0);
  };
  const part = (rows: readonly MenuRow[]) =>
    rows.map((r) => (
      <li key={r.id}>
        <button
          type="button"
          aria-expanded={r.id === shown}
          aria-controls="menu-pages"
          onClick={(e) => choose(r.id, e.detail === 0)}
          onMouseEnter={() => {
            window.clearTimeout(hover.current);
            hover.current = window.setTimeout(() => setShown(r.id), 90);
          }}
          onMouseLeave={() => window.clearTimeout(hover.current)}
          className={cn(
            "relative flex min-h-10 w-full items-center gap-2 pl-3 pr-2 text-left text-base transition-colors hover:text-foreground",
            r.id === shown ? "bg-tint font-semibold text-foreground" : "text-soft",
            rowHolds(r, pathname) && "before:absolute before:inset-y-1.5 before:left-0 before:w-1 before:bg-primary before:content-['']",
          )}
        >
          <RowName row={r} />
          <CaretRightIcon aria-hidden="true" className={cn("ml-auto size-4 shrink-0", r.id === shown ? "opacity-100" : "opacity-0")} />
        </button>
      </li>
    ));
  return (
    <div className="mx-auto max-w-[1440px] px-6 pb-4 pt-5">
      <div className="grid grid-cols-[18rem_minmax(0,1fr)] gap-x-10">
        <div className="border-r-2 border-border pr-4">
          <p className="pl-3 text-sm font-semibold text-muted-foreground">The road, step by step</p>{" "}
          <ul className="mt-1">{part(ROAD_ROWS)}</ul>{" "}
          <p className="mt-4 pl-3 text-sm font-semibold text-muted-foreground">Beside the road</p>{" "}
          <ul className="mt-1">{part([...BESIDE_ROWS, LEARN_ROW])}</ul>
        </div>{" "}
        <div id="menu-pages" ref={panel} role="region" aria-label={row.step ? `Step ${row.step}: ${row.name}` : row.name}>
          <p className="flex items-center gap-2 pl-3 font-heading text-lg font-bold text-foreground">
            <RowName row={row} />
          </p>{" "}
          <div className="mt-2 columns-2 gap-x-8 xl:columns-3">
            <RowPages row={row} pathname={pathname} onPick={onPick} />
          </div>
        </div>
      </div>{" "}
      <div className="mt-3">
        <MenuFoot pathname={pathname} onPick={onPick} pages={[...DATA_MENU_FOOTER, ...MENU_EXTRA]} />
      </div>
    </div>
  );
}

/** A tile of the phone menu's grid: a link to a top task, or a part that opens its pages. */
const TILE = "relative flex h-full min-h-11 items-center border-2 px-3 py-1.5 text-base font-semibold leading-snug";

const BESIDE_ID = "menu-beside";
const MORE_ID = "menu-more";

/**
 * The phone's menu (Dec 2 2026: a row for every step and group ran far past the screen): the top tasks as a grid, then
 * one row per step of the road, Beside the road, Learn and the hubs. A row opens its pages in place of the list, with
 * a way back; Back puts you on the row you opened.
 */
function PhoneMenu({ pathname, onPick }: { pathname: string; onPick: () => void }) {
  const account = useAccountLink();
  const [trail, setTrail] = React.useState<string[]>([]);
  const rows = React.useRef<Record<string, HTMLButtonElement | null>>({});
  const back = React.useRef<HTMLButtonElement>(null);
  const last = React.useRef<string | null>(null);
  React.useEffect(() => {
    if (trail.length) back.current?.focus();
    else if (last.current) rows.current[last.current]?.focus();
  }, [trail]);
  const open = (id: string) => {
    last.current = id;
    setTrail((t) => [...t, id]);
  };
  const goBack = () =>
    setTrail((t) => {
      last.current = t.at(-1) ?? null;
      return t.slice(0, -1);
    });
  const setRow = React.useCallback((el: HTMLButtonElement | null) => {
    if (el?.dataset.row) rows.current[el.dataset.row] = el;
  }, []);
  const here = trail.at(-1);
  const hub = (name: string, n?: number) => (
    <button ref={back} type="button" onClick={goBack} className="flex min-h-12 items-center gap-2 text-base font-semibold text-soft">
      <CaretLeftIcon aria-hidden="true" className="size-5 shrink-0" />
      {n ? `Back to ${name}` : "Back to the menu"}
    </button>
  );
  if (here) {
    const row = ALL_ROWS.find((r) => r.id === here);
    return (
      <nav aria-label="Menu" className="pt-1">
        {hub(trail.length > 1 ? "Beside the road" : "", trail.length > 1 ? 1 : undefined)}{" "}
        {here === BESIDE_ID ? (
          <>
            <p className="mt-2 font-heading text-xl font-bold">Beside the road</p>{" "}
            {/* Every group's pages under its own name: a page is three taps from home, as each step's is. */}
            <div className="mt-1">
              <RowPages row={{ id: BESIDE_ID, name: "Beside the road", groups: MENU_BESIDE }} pathname={pathname} onPick={onPick} />
            </div>
          </>
        ) : here === MORE_ID ? (
          <>
            <p className="mt-2 font-heading text-xl font-bold">All data and calculators</p>{" "}
            <ul className="mt-1">
              {[...DATA_MENU_FOOTER, APP_PAGE].map((p) => (
                <li key={p.href}>
                  <MenuLink page={p} pathname={pathname} onPick={onPick} />{" "}
                </li>
              ))}
            </ul>
          </>
        ) : row ? (
          <>
            <p className="mt-2 flex items-center gap-2 font-heading text-xl font-bold">
              <RowName row={row} />
            </p>{" "}
            <div className="mt-1">
              <RowPages row={row} pathname={pathname} onPick={onPick} />
            </div>
          </>
        ) : null}
      </nav>
    );
  }
  const besideHere = BESIDE_ROWS.some((r) => rowHolds(r, pathname));
  const linkTile = (p: SitePage) => (
    <li key={p.href} className="min-w-0">
      <IntentLink
        href={p.href}
        onClick={onPick}
        aria-current={pathname === p.href ? "page" : undefined}
        className={cn(TILE, pathname === p.href || under(pathname, p.href) ? "border-primary bg-tint" : "border-border")}
      >
        {keepWhole(p.name)}
        <LinkPending kind="row" />
      </IntentLink>{" "}
    </li>
  );
  const openTile = (row: MenuRow, holds: boolean) => (
    <li key={row.id} className="min-w-0">
      <button
        ref={setRow}
        data-row={row.id}
        type="button"
        onClick={() => open(row.id)}
        className={cn(TILE, "w-full gap-2 text-left", holds ? "border-primary bg-tint" : "border-border")}
      >
        <RowName row={row} />
        <CaretRightIcon aria-hidden="true" className="ml-auto size-4 shrink-0" />
      </button>{" "}
    </li>
  );
  return (
    <nav aria-label="Menu" className="pt-2">
      <ul className="grid grid-cols-2 gap-2">{[...BAR_PAGES, FOR_PROFESSIONALS].map(linkTile)}</ul>{" "}
      <p className="mt-4 text-sm font-semibold text-muted-foreground">The road, step by step</p>{" "}
      <ul className="mt-1.5 grid grid-cols-2 gap-2">{ROAD_ROWS.map((r) => openTile(r, rowHolds(r, pathname)))}</ul>{" "}
      <ul className="mt-4 grid grid-cols-2 gap-2">
        {openTile({ id: BESIDE_ID, name: "Beside the road", groups: MENU_BESIDE }, besideHere)}
        {openTile(LEARN_ROW, rowHolds(LEARN_ROW, pathname))}
        {openTile({ id: MORE_ID, name: "All data and calculators", groups: [] }, false)}
        {linkTile(EMAIL_PREFERENCES)}
      </ul>{" "}
      {pathname !== "/login" ? (
        <IntentLink
          href={account.href}
          onClick={onPick}
          className="relative mt-4 flex min-h-12 items-center justify-center border-2 border-[var(--object-border)] bg-[#141414] px-3 text-base font-semibold text-white"
        >
          {account.name}
          <LinkPending kind="row" />
        </IntentLink>
      ) : null}
    </nav>
  );
}

export default function SiteHeader() {
  const pathname = usePathname();
  const account = useAccountLink();
  const [open, setOpen] = React.useState(false);
  const barRef = React.useRef<HTMLElement>(null);
  const buttonRef = React.useRef<HTMLButtonElement>(null);

  // A route change closes the menu: one left open covers the page asked for.
  const [shownFor, setShownFor] = React.useState(pathname);
  if (shownFor !== pathname) {
    setShownFor(pathname);
    setOpen(false);
  }

  React.useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      // Focus goes back to the button that opened the menu, not to the page.
      setOpen(false);
      buttonRef.current?.focus();
    };
    const onDown = (e: MouseEvent) => {
      if (barRef.current && !barRef.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("mousedown", onDown);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("mousedown", onDown);
    };
  }, [open]);

  // A tap on a menu link closes the menu. A route change closes it too, but a link to the page already open changes no
  // route, so the menu stayed over the page and the tap looked dead (Oct 26 2026: two phone visitors tapped "For
  // attorneys" three times each while on that page, then left).
  const close = () => setOpen(false);
  const onBar = BAR_PAGES.some((p) => under(pathname, p.href));
  // The menu button reads as where you are on any page the bar doesn't name: a data page, a Learn page, an article.
  const inMenu = !onBar && (isDataPath(pathname) || isLearnPath(pathname));

  return (
    <header
      ref={barRef}
      data-site-header=""
      style={{ height: "var(--site-header-h)" }}
      className="fixed inset-x-0 top-0 z-[45] border-b-2 border-black bg-[#141414] print:hidden before:pointer-events-none before:absolute before:inset-x-0 before:bottom-full before:h-screen before:bg-[#141414] before:content-['']"
    >
      {/* Black in both themes, like the footer (owner, Oct 15 2026): the bar is dark-scoped, the menu below keeps the
          page's theme. The backing above the bar (before:) is its own colour reaching up behind it: an in-app browser
          (Telegram's, Nov 24 2026) lays its own bar over the page and leaves a strip above ours where the page
          scrolled through. */}
      <div className="dark mx-auto flex h-full max-w-[1440px] items-center gap-2 px-4 text-foreground sm:px-6 lg:gap-3 lg:px-4 xl:px-6">
        <IntentLink
          href="/"
          className="logo-link relative flex h-11 shrink-0 items-center gap-2 font-heading text-xl font-bold text-foreground group/logo"
        >
          {/* Hover (Oct 15 2026: the logo gave no sign it's a link): a lit ground behind it, the mark tips, "Tracker"
              turns lime and the wordmark takes the lime underline (`.logo-link`). Loading, the mark spins. */}
          <LogoMark />
          <span className="hover-underline">
            <span className="text-primary-text">PERM</span> <span className="logo-word">Tracker</span>
          </span>
        </IntentLink>{" "}
        {/* The one box: a field from 1280px, a search button narrower (it opens the same box). */}
        <div className="ml-auto flex min-w-0 items-center lg:ml-0 xl:ml-2 xl:flex-1">
          {/* 13rem from 1280px leaves the bar room for its links and the gear, and the field takes what's left up to
              26rem. Nothing grows past 1440px, where the bar stops growing: a 17rem floor and larger links from
              1536px ran the field 75px into "Case status" (Dec 3 2026; tests/e2e/header-fits.spec.ts measures every
              desktop width). */}
          <SiteSearch className="w-full min-w-[13rem] max-w-[26rem]" />
        </div>{" "}
        <nav aria-label="Main" className="hidden items-center lg:ml-auto lg:flex xl:ml-3">
          {BAR_PAGES.map((p) => (
            <React.Fragment key={p.href}>
              <BarLink page={p} current={under(pathname, p.href)} />{" "}
            </React.Fragment>
          ))}
          {/* The professionals' page, from 1440px: narrower, the bar's five, the field and the gear fill the row, and
              the menu carries it at every width. */}
          <span className="hidden min-[1440px]:contents">
            <BarLink page={FOR_PROFESSIONALS} current={under(pathname, FOR_PROFESSIONALS.href)} />
          </span>
        </nav>{" "}
        <div className="flex items-center gap-1 lg:gap-2">
          {/* The gear: every alert and email in one place, signed in or not (Dec 2 2026). From 1280px, where the bar
              has room beside its links and the field; narrower, the menu carries it. */}
          <IntentLink
            href={EMAIL_PREFERENCES.href}
            aria-label={EMAIL_PREFERENCES.name}
            title={EMAIL_PREFERENCES.name}
            aria-current={under(pathname, EMAIL_PREFERENCES.href) ? "page" : undefined}
            className="relative hidden size-11 items-center justify-center text-white/80 transition-colors hover:text-white xl:flex [&[aria-current=page]]:text-primary"
          >
            <GearSixIcon className="size-6" weight="bold" aria-hidden="true" />
          </IntentLink>{" "}
          {pathname !== "/login" ? (
            <IntentLink
              href={account.href}
              className="relative hidden h-10 items-center whitespace-nowrap border border-input bg-card px-3 text-base font-semibold text-foreground transition-colors hover:bg-accent lg:flex"
            >
              {account.name}
              <LinkPending kind="button" />
            </IntentLink>
          ) : null}{" "}
          <button
            ref={buttonRef}
            type="button"
            aria-expanded={open}
            aria-controls="site-menu"
            onClick={() => setOpen((v) => !v)}
            className={cn(
              "flex h-11 items-center gap-2 border-b-2 px-2 text-base font-semibold text-foreground hover:bg-accent",
              inMenu || open ? "border-primary-text" : "border-transparent",
            )}
          >
            {open ? <XIcon aria-hidden="true" className="size-5" /> : <ListIcon aria-hidden="true" className="size-5" />}
            Menu
          </button>
        </div>
      </div>

      {/* The page behind the open phone sheet dims, as it does behind a dialog, so the sheet reads as the layer in
          front; a tap on the dimmed page closes it. Not focusable: the menu button and Escape stay the keyboard's way
          out. */}
      {open ? (
        <div
          aria-hidden="true"
          data-testid="mobile-menu-backdrop"
          onClick={close}
          className="fixed inset-x-0 bottom-0 top-[var(--site-header-h)] bg-black/50 lg:hidden"
        />
      ) : null}
      {open ? (
        <div id="site-menu" className="animate-fade-in">
          <div className="absolute inset-x-0 top-full hidden max-h-[calc(70dvh-var(--site-header-h))] overflow-y-auto overscroll-contain border-b-2 border-black bg-popover shadow-hard lg:block">
            <nav aria-label="Every page">
              <WideMenu pathname={pathname} onPick={close} />
            </nav>
          </div>
          <div className="absolute inset-x-0 top-full max-h-[calc(100dvh-var(--site-header-h))] overflow-y-auto overscroll-contain border-b-2 border-black bg-popover px-4 pb-8 shadow-hard md:left-auto md:right-[calc(1rem_+_env(safe-area-inset-right,0px))] md:w-[26rem] md:border-x-2 lg:hidden">
            <PhoneMenu pathname={pathname} onPick={close} />
          </div>
        </div>
      ) : null}
    </header>
  );
}
