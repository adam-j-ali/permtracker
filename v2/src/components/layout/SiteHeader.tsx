"use client";

/**
 * The public site's header: one 64px bar, black in both themes, on every public page (Oct 14 2026; slimmed to the
 * top tasks and one search box on Dec 1 2026, U1 stage 5).
 *
 *   PERM Tracker | [ Case number, name or date ] Case status · Wage requests · PERM backlog · USCIS and visas · Employers · For professionals | Sign in | Menu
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
import { CaretDownIcon, CircleNotchIcon, GearSixIcon, ListIcon, XIcon } from "@phosphor-icons/react";
import { StepNumber } from "@/components/layout/StepNumber";

import { IntentLink } from "@/components/ui/intent-link";
import { SiteSearch } from "@/components/search/SiteSearch";
import { LogoMark } from "./LogoMark";
import {
  DATA_MENU_FOOTER,
  EMAIL_PREFERENCES,
  FOR_PROFESSIONALS,
  HEADER_PAGES,
  LEARN_PAGES,
  MENU_BESIDE,
  MENU_EXTRA,
  MENU_ROAD,
  ROAD_STEP,
  SECTIONS,
  groupPages,
  isDataPath,
  type DataGroup,
  type SitePage,
} from "@/lib/siteMap";
import { isArticlePath } from "@/lib/breadcrumbNames";
import { keepWhole } from "@/components/ui/keep-whole";
import { cn } from "@/lib/utils";

const BAR_PAGES: readonly SitePage[] = Object.values(HEADER_PAGES);

/** Whether a path is the bar link's page or one under it (a month under the backlog, an employer under Employers). */
function under(path: string, href: string): boolean {
  return path === href || path.startsWith(`${href}/`);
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

/** A link in the bar: the current page (or one under it) marked by a green rule under it. */
function BarLink({ page, current }: { page: SitePage; current: boolean }) {
  return (
    <IntentLink
      href={page.href}
      aria-current={current ? "page" : undefined}
      className={cn(
        "relative flex h-11 items-center whitespace-nowrap border-b-2 px-2 text-[15px] transition-colors 2xl:px-3 2xl:text-base",
        current ? "border-primary-text font-semibold text-foreground" : "border-transparent text-soft hover:text-foreground",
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


/** A group's heading: its step number on the road, when it has one, and its name. */
function GroupName({ group }: { group: DataGroup }) {
  const n = ROAD_STEP[group];
  return (
    <>
      {n ? <StepNumber n={n} /> : null}{" "}
      <span>
        {n ? <span className="sr-only">Step {n}: </span> : null}
        {keepWhole(group)}
      </span>
    </>
  );
}

/** A group's pages as a list, the calculators under their own quiet label. */
function GroupList({ group, pathname, onPick }: { group: DataGroup; pathname: string; onPick: () => void }) {
  const { data, tools } = groupPages(group);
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

/** One group as a block of the wide menu: its heading and pages, never split across two columns. */
function GroupBlock({ group, pathname, onPick }: { group: DataGroup; pathname: string; onPick: () => void }) {
  return (
    <div className="mb-6 break-inside-avoid">
      <p className="flex items-center gap-2 pl-3 font-heading text-base font-bold text-foreground">
        <GroupName group={group} />
      </p>{" "}
      <div className="mt-1">
        <GroupList group={group} pathname={pathname} onPick={onPick} />
      </div>
    </div>
  );
}

/** The wide screen's menu: every page, the road in its order down the columns, then the groups beside it and Learn. */
function WideMenu({ pathname, onPick }: { pathname: string; onPick: () => void }) {
  return (
    <div className="mx-auto max-w-[1440px] px-6 pb-4 pt-6">
      <p className="pl-3 text-sm font-semibold text-muted-foreground">Your case first, then every step to a green card</p>{" "}
      <div className="mt-3 columns-4 gap-x-8">
        {(["Your case", ...MENU_ROAD] as DataGroup[]).map((g) => (
          <GroupBlock key={g} group={g} pathname={pathname} onPick={onPick} />
        ))}
      </div>{" "}
      <div className="grid grid-cols-4 gap-x-8 border-t-2 border-border pt-5">
        <div className="col-span-3">
          <p className="pl-3 text-sm font-semibold text-muted-foreground">Beside the road</p>{" "}
          <div className="mt-3 columns-3 gap-x-8">
            {MENU_BESIDE.map((g) => (
              <GroupBlock key={g} group={g} pathname={pathname} onPick={onPick} />
            ))}
          </div>
        </div>{" "}
        <div>
          <p className="pl-3 font-heading text-base font-bold text-foreground">Learn</p>{" "}
          <ul className="mt-1">
            {LEARN_PAGES.map((p) => (
              <li key={p.href}>
                <MenuLink page={p} pathname={pathname} onPick={onPick} />{" "}
              </li>
            ))}
          </ul>
        </div>
      </div>{" "}
      <ul className="mt-2 flex flex-wrap gap-x-8 border-t-2 border-border pt-2">
        {[...DATA_MENU_FOOTER, ...MENU_EXTRA].map((p) => (
          <li key={p.href}>
            <MenuLink page={p} pathname={pathname} onPick={onPick} />{" "}
          </li>
        ))}
      </ul>
    </div>
  );
}

/** A fold of the phone's menu: one group, shut until it's tapped, opened already when it holds the page you're on. */
function Fold({ group, pathname, onPick }: { group: DataGroup; pathname: string; onPick: () => void }) {
  const holdsHere = SECTIONS.some((s) => s.group === group && under(pathname, s.href));
  return (
    <details className="group" open={holdsHere || undefined}>
      <summary className="flex min-h-12 cursor-pointer list-none items-center gap-2 text-lg font-semibold [&::-webkit-details-marker]:hidden">
        <GroupName group={group} />
        <CaretDownIcon aria-hidden="true" className="ml-auto size-5 shrink-0 transition-transform group-open:rotate-180 motion-reduce:transition-none" />
      </summary>
      <div className="pb-3">
        <GroupList group={group} pathname={pathname} onPick={onPick} />
      </div>
    </details>
  );
}

/** The phone's menu: the top tasks, then one fold per step of the road and per group beside it, then Learn. */
function PhoneMenu({ pathname, onPick }: { pathname: string; onPick: () => void }) {
  return (
    <nav aria-label="Menu" className="divide-y divide-border">
      {BAR_PAGES.map((p) => (
        <MenuLink key={p.href} page={p} pathname={pathname} onPick={onPick} big />
      ))}
      <Fold group="Your case" pathname={pathname} onPick={onPick} />
      <div className="pt-4">
        <p className="text-sm font-semibold text-muted-foreground">The road, step by step</p>
      </div>
      {MENU_ROAD.map((g) => (
        <Fold key={g} group={g} pathname={pathname} onPick={onPick} />
      ))}
      <div className="pt-4">
        <p className="text-sm font-semibold text-muted-foreground">Beside the road</p>
      </div>
      {MENU_BESIDE.map((g) => (
        <Fold key={g} group={g} pathname={pathname} onPick={onPick} />
      ))}
      <details className="group" open={isLearnPath(pathname) || undefined}>
        <summary className="flex min-h-12 cursor-pointer list-none items-center gap-2 text-lg font-semibold [&::-webkit-details-marker]:hidden">
          Learn
          <CaretDownIcon aria-hidden="true" className="ml-auto size-5 shrink-0 transition-transform group-open:rotate-180 motion-reduce:transition-none" />
        </summary>
        <ul className="pb-3">
          {LEARN_PAGES.map((p) => (
            <li key={p.href}>
              <MenuLink page={p} pathname={pathname} onPick={onPick} />{" "}
            </li>
          ))}
        </ul>
      </details>
      <ul className="py-2">
        {[...DATA_MENU_FOOTER, ...MENU_EXTRA].map((p) => (
          <li key={p.href}>
            <MenuLink page={p} pathname={pathname} onPick={onPick} />{" "}
          </li>
        ))}
      </ul>
      {pathname !== "/login" ? <MenuLink page={{ href: "/login", name: "Sign in" }} pathname={pathname} onPick={onPick} big /> : null}
    </nav>
  );
}

export default function SiteHeader() {
  const pathname = usePathname();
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
          {/* 13rem from 1280px leaves the bar room for its links and the gear; wider screens give the field more. */}
          <SiteSearch className="w-full min-w-[13rem] max-w-[26rem] 2xl:min-w-[17rem]" />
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
              href="/login"
              className="relative hidden h-10 items-center whitespace-nowrap border border-input bg-card px-3 text-base font-semibold text-foreground transition-colors hover:bg-accent lg:flex"
            >
              Sign in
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
          <div className="absolute inset-x-0 top-full hidden max-h-[calc(100dvh-var(--site-header-h))] overflow-y-auto overscroll-contain border-b-2 border-black bg-popover shadow-hard lg:block">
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
