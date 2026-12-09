/**
 * External Links
 *
 * Single source of truth for every off-site URL the app renders: the brand's
 * owned pages, the one personal profile the site names, and where a bug
 * report or an idea goes.
 *
 * NO GITHUB HANDLE ANYWHERE ON THE PUBLIC SITE. No URL here points at the
 * source repository, so none can come back through a call site; the deploy
 * pipeline still targets the repository (`src/app/api/cron/dispatch/jobs.ts`),
 * it is simply not a public link. Bug reports and feature requests go to the
 * support mailbox. The X account is linked from the footer and the About
 * contact line only, never on the Organization node.
 */

/**
 * The brand's owned surfaces. Each one is a page Google can read and
 * corroborate the name against ("web references to the site" is the last
 * source in its site-names doc), and each is emitted as an Organization
 * `sameAs` in structured data. Each resolves and names PERM Tracker.
 */
export const MEDIUM_PROFILE_URL = "https://medium.com/@permtracker";
export const PRODUCT_HUNT_URL = "https://www.producthunt.com/products/perm-tracker";
/** The brand's LinkedIn company page (Nov 8 2026): a /company/ page, never a person's /in/ profile. */
export const LINKEDIN_COMPANY_URL = "https://www.linkedin.com/company/permtracker";
/** A personal profile, declared on the Person node, never on the Organization. */
export const LINKEDIN_SABRINA_URL = "https://www.linkedin.com/in/sabrina-soltau-5b2682171";
/**
 * Her D.C. Bar membership record (public, no business details on it), linked
 * with her consent (Oct 10 2026). The bar's own page is the strongest proof
 * that the attorney the site names is licensed; it goes on her Person node.
 */
export const DC_BAR_SABRINA_URL = "https://my.dcbar.org/directorymemberships?id=001Qr00000ShxeSIAR";
/**
 * The brand's own X account (Nov 8 2026). Brand-owned, so it is linked in the
 * footer and the About page and is also an Organization `sameAs`.
 */
export const X_PROFILE_URL = "https://x.com/permtracker";
/** The brand's Bluesky account, handle verified by the domain's `_atproto` TXT record (Nov 8 2026). */
export const BLUESKY_URL = "https://bsky.app/profile/permtracker.app";
/** The brand's YouTube channel, home of the explainer videos (Nov 8 2026). */
export const YOUTUBE_URL = "https://www.youtube.com/@permtracker";
/** The brand's Facebook Page (Nov 8 2026): a Page, never a person's profile. */
export const FACEBOOK_URL = "https://www.facebook.com/permtracker";
/** The brand's Instagram business account (Nov 9 2026), linked to the Facebook Page. */
export const INSTAGRAM_URL = "https://www.instagram.com/permtracker";
/** The brand's Threads account (Nov 9 2026), run from the Instagram account. */
export const THREADS_URL = "https://www.threads.com/@permtracker";
/** The brand's TikTok account (Nov 9 2026). */
export const TIKTOK_URL = "https://www.tiktok.com/@permtracker";
/** The brand's Crunchbase company page (Nov 9 2026): a structured-data profile only, no footer icon. */
export const CRUNCHBASE_URL = "https://www.crunchbase.com/organization/perm-tracker";

/**
 * Where people leave a review of the site: the form on /reviews (since Oct 23 2026; Senja's hosted form before,
 * whose reviews a daily job still copies in for links already sent).
 */
export const REVIEW_URL = "https://permtracker.app/reviews#write";

/**
 * The review form, with the stars already picked when a score is given, and where the review was asked for
 * (`from`, one of convex/lib/reviewSources.ts's REVIEW_VIAS), which the review keeps.
 */
export function reviewUrlWithRating(stars?: number, from?: string): string {
  const params = new URLSearchParams();
  if (stars !== undefined && Number.isInteger(stars) && stars >= 1 && stars <= 5) params.set("rating", String(stars));
  if (from) params.set("from", from);
  const query = params.toString();
  return query ? `https://permtracker.app/reviews?${query}#write` : REVIEW_URL;
}

/** The one support address, also rendered on the contact page. */
export const SUPPORT_EMAIL_ADDRESS = "support@permtracker.app";

/**
 * Where a bug report or an idea goes: the support mailbox, with the subject
 * pre-filled so the two arrive sorted.
 */
export const BUG_REPORT_URL = `mailto:${SUPPORT_EMAIL_ADDRESS}?subject=Bug%20report`;
export const FEATURE_REQUEST_URL = `mailto:${SUPPORT_EMAIL_ADDRESS}?subject=Feature%20request`;

export interface SocialLink {
  href: string;
  label: string;
  icon: "twitter" | "linkedin" | "bluesky" | "youtube" | "facebook" | "instagram" | "threads" | "tiktok";
}

/**
 * Social profiles rendered in the footer.
 *
 * Only list a profile here once it actually exists and resolves. The footer
 * renders this array as-is, so an entry that 404s ships a dead link on every
 * page. Omitting a network is strictly better than linking its bare homepage,
 * which is what these used to do.
 */
export const SOCIAL_LINKS = [
  // x.com rather than twitter.com: twitter.com only 301s here, and the footer
  // glyph is already the X mark. Label names the platform but keeps the old
  // name for recognition, since the icon alone is still ambiguous to many users.
  { href: X_PROFILE_URL, label: "X (formerly Twitter)", icon: "twitter" },
  // The brand's company page (Nov 8 2026). Her own profile stays where the site
  // is about her: the About page and her Person node.
  {
    href: LINKEDIN_COMPANY_URL,
    label: "LinkedIn",
    icon: "linkedin",
  },
  { href: BLUESKY_URL, label: "Bluesky", icon: "bluesky" },
  { href: YOUTUBE_URL, label: "YouTube", icon: "youtube" },
  { href: FACEBOOK_URL, label: "Facebook", icon: "facebook" },
  { href: INSTAGRAM_URL, label: "Instagram", icon: "instagram" },
  { href: THREADS_URL, label: "Threads", icon: "threads" },
  { href: TIKTOK_URL, label: "TikTok", icon: "tiktok" },
] as const satisfies readonly SocialLink[];

/**
 * Which bylines are PEOPLE, and where to find them.
 *
 * Articles are credited to the site's team, not a named person: each MDX file
 * carries its type's byline (CONTENT_TYPE_CONFIG[type].byline in
 * src/lib/content/types.ts), and content-frontmatter.test.ts holds every file
 * to it. A team byline is emitted as an Organization tied to the site's own.
 *
 * This map is the gate a person's name has to pass before any byline could
 * publish it as a Person: a listed name becomes a Person with `sameAs`, its
 * profile being what turns a name into a checkable identity. Anything absent
 * stays an Organization, so a new name in a frontmatter file cannot silently
 * invent a person with no profile behind them.
 */
export const KNOWN_PERSON_AUTHORS: Record<string, { url: string }> = {
  "Sabrina Soltau": { url: LINKEDIN_SABRINA_URL },
};
