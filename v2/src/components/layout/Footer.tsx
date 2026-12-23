"use client";

/**
 * The footer: three columns of links, then one line for the legal pages and
 * the colour theme (Oct 14 2026).
 *
 * A quiet sunken band, the page's own text colours, columns folded on a phone
 * and open from 640px up. Every link comes from `lib/siteMap.ts`, so a page is
 * called here what it's called in the header and its own title.
 *
 * The signed-in app has the same footer, plus Help and Report a bug.
 *
 * Kept as a client component on purpose: in the RSC payload a client
 * component is a small reference, where a server component is its whole
 * rendered tree, on every page.
 */

import { Fragment } from "react";
import { IntentLink } from "@/components/ui/intent-link";

import {
  ButterflyIcon,
  FacebookLogoIcon,
  InstagramLogoIcon,
  ThreadsLogoIcon,
  TiktokLogoIcon,
  XLogoIcon,
  YoutubeLogoIcon,
} from "@phosphor-icons/react";
import ThemeToggle from "./ThemeToggle";
import { ReportBugButton } from "./ReportBugButton";
import { AnalyticsSwitch } from "./AnalyticsSwitch";
import { NOT_LEGAL_SERVICES } from "@/lib/constants/about";
import { SOCIAL_LINKS } from "@/lib/constants/externalLinks";
import { APP_FOOTER, FOOTER_COLUMNS, FOOTER_LEGAL } from "@/lib/siteMap";
import { keepWhole } from "@/components/ui/keep-whole";
import { BrandMark } from "@/components/ui/brand-mark";
import { OnetMark } from "@/components/data/OnetMark";
import { PhoneFold } from "@/components/ui/phone-fold";

const SOCIAL_ICONS = {
  twitter: XLogoIcon,
  // Drawn with LinkedIn's own mark below.
  linkedin: null,
  bluesky: ButterflyIcon,
  youtube: YoutubeLogoIcon,
  facebook: FacebookLogoIcon,
  instagram: InstagramLogoIcon,
  threads: ThreadsLogoIcon,
  tiktok: TiktokLogoIcon,
} as const;

const LINK = "text-soft transition-colors hover:text-foreground";

/** The four agencies most figures come from, each linked to its own site. */
const SOURCE_SITES = [
  { href: "https://www.dol.gov/agencies/eta/foreign-labor", name: "Department of Labor" },
  { href: "https://www.uscis.gov", name: "USCIS" },
  { href: "https://travel.state.gov", name: "State Department" },
  { href: "https://www.justice.gov/eoir", name: "Immigration courts (EOIR)" },
] as const;

export default function Footer({ audience = "public" }: { audience?: "public" | "app" }) {
  const year = new Date().getFullYear();

  // The signed-in app has the same footer, with Help and the bug report beside the legal pages and room under it
  // for the chat button fixed in the corner.
  const app = audience === "app";

  return (
    // Ink, in both themes: the .dark scope gives it the dark tokens.
    <footer className="dark bg-[#141414] text-foreground print:hidden">
      <div className={app ? "mx-auto max-w-[1440px] px-4 pt-12 pb-28 sm:px-6" : "mx-auto max-w-[1440px] px-4 py-12 sm:px-6"}>
        <div className="grid grid-cols-1 sm:grid-cols-2 sm:gap-x-8 sm:gap-y-10 lg:grid-cols-[1.4fr_1fr_1fr_1fr]">
          <div className="mb-8 sm:col-span-2 sm:mb-0 lg:col-span-1">
            {/* The brand name links home from every page. */}
            <IntentLink href="/" className="logo-link inline-flex min-h-11 items-center font-heading text-xl font-bold text-foreground">
              <span className="hover-underline">
                <span className="text-primary-text">PERM</span> <span className="logo-word">Tracker</span>
              </span>
            </IntentLink>{" "}
            <p className="mt-3 max-w-xs text-base text-soft">
              DOL&apos;s live data and a daily USCIS sample for every step to a green card, and deadlines for the work. Free for applicants and attorneys.
            </p>{" "}
            <div className="mt-4 flex gap-2">
              {SOCIAL_LINKS.map(({ href, label, icon }) => {
                const Icon = SOCIAL_ICONS[icon];
                return (
                  <a
                    key={label}
                    href={href}
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label={label}
                    className="flex size-11 items-center justify-center text-soft transition-colors hover:text-foreground"
                  >
                    {/* LinkedIn's own mark, as its rules allow for a link to our company page. */}
                    {Icon ? <Icon className="size-5" /> : <BrandMark brand="linkedin" className="size-6" />}
                  </a>
                );
              })}
            </div>
          </div>{" "}
          {FOOTER_COLUMNS.map((col) => (
            // Folded on a phone, so the three columns don't run for screens; open from 640px up.
            <nav key={col.title} aria-label={col.title} className="border-b border-border sm:border-b-0">
              <PhoneFold plain title={<span className="font-heading text-base font-bold text-foreground">{keepWhole(col.title)}</span>}>
                <ul className="pb-2 sm:mt-2 sm:pb-0">
                  {col.pages.map((p) => (
                    <li key={p.href}>
                      <IntentLink href={p.href} className={`flex min-h-11 items-center text-base ${LINK}`}>
                        <span className="hover-underline">{p.name}</span>
                      </IntentLink>{" "}
                    </li>
                  ))}
                </ul>
              </PhoneFold>
            </nav>
          ))}
        </div>

        {/* Where the figures come from. The agencies are named in words (their seals need written permission);
            O*NET gives its mark for crediting it. */}
        <nav aria-label="Data sources" className="mt-10 flex flex-wrap items-center gap-x-6 border-t border-border pt-4 text-sm">
          <span className="text-muted-foreground">Data from</span>{" "}
          {SOURCE_SITES.map((src) => (
            <Fragment key={src.href}>
              <a href={src.href} target="_blank" rel="noopener noreferrer" className={`flex min-h-11 items-center ${LINK}`}>
                <span className="hover-underline">{src.name}</span>
              </a>{" "}
            </Fragment>
          ))}
          <OnetMark />
        </nav>{" "}

        <div className="mt-6 flex flex-col gap-4 border-t border-border pt-6 lg:flex-row lg:items-center lg:justify-between">
          <nav aria-label="Legal" className="flex flex-wrap gap-x-6 text-sm">
            {(app ? [...APP_FOOTER, ...FOOTER_LEGAL] : FOOTER_LEGAL).map((p) => (
              <Fragment key={p.href}>
                <IntentLink href={p.href} className={`flex min-h-11 items-center ${LINK}`}>
                  <span className="hover-underline">{p.name}</span>
                </IntentLink>{" "}
              </Fragment>
            ))}
            {app ? <ReportBugButton className={`flex min-h-11 items-center gap-1.5 ${LINK}`} /> : null}
          </nav>{" "}
          <div className="flex items-center">
            <ThemeToggle />
          </div>
        </div>{" "}
        <AnalyticsSwitch />

        <p className="mt-6 max-w-3xl text-sm text-muted-foreground">{NOT_LEGAL_SERVICES}</p>{" "}
        <p className="mt-2 text-sm text-muted-foreground">
          &copy; {year} PERM Tracker
        </p>
      </div>
    </footer>
  );
}
