/**
 * The signed-in app's navigation. The public site's pages, names and menus
 * live in `lib/siteMap.ts`.
 */

import { HEADER_PAGES } from "@/lib/siteMap";

export interface NavLink {
  href: string;
  label: string;
  /**
   * Accessible name, when the visible label alone is ambiguous.
   *
   * Only needed where two links share a visible label but go to different
   * places - a screen reader user pulling up a list of links sees the name,
   * not the URL, so two identical entries are indistinguishable. Lighthouse
   * flags it as "Identical links have the same purpose".
   *
   * MUST CONTAIN THE VISIBLE LABEL AS A SUBSTRING (WCAG 2.5.3, Label in
   * Name). Speech-input users say what they can see, so an accessible name
   * that drops or rewords the visible text makes the control unspeakable.
   */
}

/**
 * Navigation links for authenticated pages
 * Used in the main Header component
 */
export const AUTHENTICATED_NAV_LINKS = [
  { href: "/dashboard", label: "Dashboard" },
  { href: "/cases", label: "Cases" },
  { href: "/calendar", label: "Calendar" },
  { href: "/timeline", label: "Timeline" },
] as const satisfies readonly NavLink[];

/** The waiting side's home, by one name everywhere it's named (WaitingHome's heading, the tab, the breadcrumbs). */
export const WAITING_HOME_NAME = "Your journey";

/** The same pages, named for someone waiting on their own green card: their home and their own cases. */
export const WAITING_NAV_LINKS = [
  { href: "/dashboard", label: WAITING_HOME_NAME },
  { href: "/cases", label: "Your cases" },
  { href: "/calendar", label: "Calendar" },
  { href: "/timeline", label: "Timeline" },
] as const satisfies readonly NavLink[];

/** The public pages the app's header opens: the site's home page, then the header's own pages, named as it names them. */
export const PUBLIC_SITE_LINKS: readonly NavLink[] = [
  { href: "/", label: "Home page" },
  ...Object.values(HEADER_PAGES).map((p) => ({ href: p.href, label: p.name })),
  { href: "/case-search", label: "Search every case" },
];

/**
 * Admin navigation link (conditionally shown based on user email)
 */
export const ADMIN_NAV_LINK: NavLink = {
  href: "/admin",
  label: "Admin",
};
