/**
 * The one layout every email uses: a slim black band with the name, what happened in large type (`hero`), the body on a
 * white card, and a small footer (why they got it, one row of links, the postal address).
 *
 * 600px at most, one column, tables only. Styles are inline because mail apps drop stylesheets; the two `<style>` blocks
 * hold what can't be inline: dark mode and phone widths.
 */

import { Body, Container, Head, Html, Preview, Section, Text, Link } from "react-email";
import * as React from "react";

import { POSTAL_ADDRESS } from "../../lib/constants/about";
import { SITE_URL } from "../../../convex/lib/links";
import { NOTIFICATION_SETTINGS_PATH } from "../../../convex/lib/mailKinds";
import { EmailKeepWhole } from "./EmailKeepWhole";
import { EmailHero, HERO_FILL, type EmailHeroProps } from "./EmailHero";

export interface EmailLayoutProps {
  /** Preview text shown in email clients */
  previewText: string;
  /** What happened, in large type under the band. Every email to a reader has one; the owner's own reports don't. */
  hero?: EmailHeroProps;
  /** Email content */
  children: React.ReactNode;
  /** The email's own opt-out ("Stop these alerts"), first in the footer's row of links. */
  stopLink?: { href: string; label: string };
  /** Optional settings URL override */
  settingsUrl?: string;
  /** The settings link's text. Subscriber mail says "Email preferences" and points at the magic-link page. */
  settingsLabel?: string;
  /** Optional footer text override (default: notification-related text) */
  footerText?: string;
  /** Hide "Manage notification settings" link (for auth emails) */
  hideSettingsLink?: boolean;
  /** Extra footer content above the postal address, for a line `stopLink` can't say. */
  footerExtra?: React.ReactNode;
  /**
   * Narrower margins below 600px, for mail that is mostly lines of text (the
   * daily operator report). The card's 20px and 32px padding left a 390px
   * phone about 280px of text.
   */
  dense?: boolean;
}

/**
 * Dark mode CSS overrides.
 * Uses @media (prefers-color-scheme: dark) with !important to override inline styles.
 * Supported by: Apple Mail, iOS Mail, Outlook (macOS), some Android clients.
 * Gmail ignores this (it auto-inverts, which is unavoidable).
 *
 * This is a static string literal - no user input, safe for inline style injection.
 */
const DARK_MODE_STYLES = [
  ":root { color-scheme: light dark; supported-color-schemes: light dark; }",
  /*
   * The page background lives on this class in BOTH themes, and must not also
   * be set inline on <Body>.
   *
   * `@react-email/body@0.3.0` renders `<body {...props} style={bodyStyle}>`
   * wrapping a table whose single `<td>` receives the FULL `style` object and
   * NO className. So an inline `backgroundColor` is copied onto that unclassed
   * `<td>`, which paints across the whole width on top of the body. The dark
   * `.em-body` rule then repaints an element nobody can see, and every footer
   * node keeps resolving against the light inline value: measured at 1.34,
   * 2.33 and 3.11:1 while the greys themselves were correct for #18181b.
   *
   * Setting it here instead leaves the `<td>` transparent, so the body's own
   * background shows through and one class drives both themes.
   */
  ".em-body { background-color: #f4f4f5; }",
  "@media (prefers-color-scheme: dark) {",
  // Layout
  "  .em-body { background-color: #18181b !important; }",
  "  .em-content { background-color: #27272a !important; border-color: #52525b !important; }",
  // The header stays the black band it is in light mode, edged so it sits on the dark body.
  "  .em-header { background-color: #000001 !important; border-color: #52525b !important; }",
  "  .em-logo-perm { color: #2ECC40 !important; }",
  // Text
  "  .em-text { color: #fafafa !important; }",
  "  .em-text-body { color: #d4d4d8 !important; }",
  "  .em-text-secondary { color: #a1a1aa !important; }",
  "  .em-text-muted { color: #a1a1aa !important; }",
  // Links
  "  .em-link { color: #d4d4d8 !important; }",
  "  .em-link-blue { color: #60a5fa !important; }",
  // Dividers
  "  .em-divider { border-color: #52525b !important; }",
  // Cards
  "  .em-card { background-color: #3f3f46 !important; border-color: #52525b !important; }",
  "  .em-card-bold { background-color: #3f3f46 !important; border-color: #52525b !important; }",
  // Alert - yellow
  "  .em-alert-yellow { background-color: #422006 !important; border-color: #b45309 !important; }",
  "  .em-alert-yellow-text { color: #fbbf24 !important; }",
  // Alert - red
  "  .em-alert-red { background-color: #450a0a !important; border-color: #b91c1c !important; }",
  "  .em-alert-red-text { color: #fca5a5 !important; }",
  // Alert - green
  // A good-news block is the solid lime with ink in both themes (ink on lime 9.8:1).
  "  .em-alert-green { background-color: #2ECC40 !important; border-color: #000001 !important; }",
  "  .em-alert-green-title { color: #000001 !important; }",
  "  .em-alert-green-text { color: #000001 !important; }",
  // Info boxes
  "  .em-info-box { background-color: #3f3f46 !important; border-color: #52525b !important; }",
  "  .em-info-text { color: #a1a1aa !important; }",
  // Support boxes
  "  .em-support-box { background-color: #422006 !important; border-color: #92400e !important; }",
  "  .em-support-text { color: #fbbf24 !important; }",
  "  .em-support-link { color: #fbbf24 !important; }",
  // Status change
  // Stats table
  "  .em-stat-cell { background-color: #27272a !important; border-color: #52525b !important; }",
  "  .em-stat-number { color: #fafafa !important; }",
  // Deadline rows
  "  .em-deadline-row { background-color: #27272a !important; border-color: #52525b !important; }",
  // Activity rows
  "  .em-activity-row { border-color: #3f3f46 !important; }",
  // Buttons
  "  .em-button { border-color: #52525b !important; }",
  "  .em-cta-button { background-color: #fafafa !important; color: #18181b !important; border-color: #52525b !important; }",
  // Closure
  "  .em-closure-box { background-color: #450a0a !important; border-color: #dc2626 !important; }",
  "  .em-closure-title { color: #fca5a5 !important; }",
  "  .em-closure-reason { color: #fecaca !important; }",
  "  .em-closure-type { color: #fca5a5 !important; }",
  // Colored banners & urgency sections (keep color bg, fix borders)
  "  .em-banner { border-color: #52525b !important; }",
  // White text on colored backgrounds (prevent inversion)
  "  .em-text-white { color: #fffffe !important; }",
  // Status change arrow
  // Days remaining indicators
  "  .em-days-warning { color: #fb923c !important; }",
  "  .em-days-overdue { color: #fca5a5 !important; }",
  // Date callout sections
  "  .em-date-callout { border-color: #52525b !important; }",
  // Queue-alert stamp. This one must NOT invert: the block is a solid brand
  // fill carrying an ink label, measured at 9.82:1. Inverted it becomes white
  // on lime, which is 2.14:1 and unreadable. The off-pure #000001 is the first
  // line of defence (clients tend to leave non-pure values alone); these rules
  // are the second.
  /*
   * The hard offset is the brand device, and in dark mode it disappeared:
   * ink #000001 against the dark card #27272a measures 1.41:1. #78787E is
   * 3.39:1, clear of the 3:1 non-text floor, and still reads as a cast shadow
   * rather than a second border. The FILL stays lime with an ink label, which
   * must not invert (ink on lime 9.82:1, white on lime 2.14:1).
   */
  "  .qa-stamp { background-color: #2ECC40 !important; border-color: #000001 !important; box-shadow: 4px 4px 0 #78787E !important; }",
  "  .qa-stamp-value { color: #000001 !important; }",
  "  .em-link-strong { color: #fafafa !important; }",
  // Both queue button variants carry an ink label on a light fill, so the
  // generic .em-button dark rule above must not repaint them.
  "  .em-button-primary { background-color: #2ECC40 !important; color: #000001 !important; border-color: #000001 !important; }",
  "  .em-button-outline { background-color: #FAFAFA !important; color: #000001 !important; border-color: #000001 !important; }",
  /*
   * The hero keeps its light fill in both themes, ink on it: a status colour inverted stops meaning the status, and
   * white on the lime is 2.14:1.
   */
  ...Object.entries(HERO_FILL).map(([name, fill]) => `  .eh-${name} { background-color: ${fill} !important; }`),
  "  .eh { border-color: #000001 !important; }",
  "  .eh-ink { color: #000001 !important; }",
  // The strips keep their fills and their ink too; what's ahead goes dark with the card, its words at 7.1:1.
  "  .ss-frame { border-color: #78787E !important; }",
  "  .ss-done { background-color: #2ECC40 !important; color: #000001 !important; }",
  "  .ss-now { background-color: #F6C65B !important; color: #000001 !important; }",
  "  .ss-next, .cs-was { background-color: #FAFAFA !important; color: #000001 !important; }",
  "  .ss-ahead { background-color: #3f3f46 !important; color: #D4D4D8 !important; }",
  "  .ss-cut { border-color: #78787E !important; }",
  "  .ft-cell { border-color: #52525b; }",
  "  .ns-box { background-color: #3f3f46 !important; border-color: #78787E !important; }",
  "  .bl-track { background-color: #3f3f46 !important; }",
  // Footer copyright, on the body rather than a card. 5.18:1.
  "  .em-footer-muted { color: #8A8A93 !important; }",
  // The queue emails' filing-month box sits on .em-card (#3f3f46 in dark),
  // where the generic .em-text-secondary #a1a1aa measures 4.07:1.
  "  .qa-yours-label { color: #B4B4BC !important; }",
  // The before-and-after strip's new status keeps its fill and its ink: 9.82:1 on the lime, 2.14:1 if it inverted.
  "  .cs-block-live { background-color: #2ECC40 !important; color: #000001 !important; }",
  "  .cs-block-wait { background-color: #F6C65B !important; color: #000001 !important; }",
  "  .cs-block-aside { background-color: #E8A33D !important; color: #000001 !important; }",
  "  .cs-block-bad { background-color: #E05A44 !important; color: #000001 !important; }",
  "  .cs-block-withdrawn { background-color: #C3AEEB !important; color: #000001 !important; }",
  "  .cs-block-closed { background-color: #FAFAFA !important; color: #000001 !important; }",
  "  .cs-block-value { color: #000001 !important; }",
  // The figure table sits directly on the card. #2A2A2A would be 1.36:1 there.
  "  .cs-fig-label { color: #D4D4D8 !important; }",
  "  .cs-fig-value { color: #FAFAFA !important; }",
  // The rating boxes stay paper-on-ink like the outline buttons.
  "  .rt-box { background-color: #FAFAFA !important; color: #000001 !important; border-color: #000001 !important; }",
  "}",
].join("\n");

/**
 * Phone widths. Mail apps on a phone honour these; Outlook's Word engine ignores media queries and is never this narrow.
 *
 * The container and the card carry their class on a table and their padding on its one cell, so each rule names the
 * cell: on the table it would add to the cell's padding instead of replacing it.
 */
const RESPONSIVE_STYLES = [
  "@media only screen and (max-width: 600px) {",
  "  .em-container > tbody > tr > td { padding: 8px !important; }",
  "  .em-dense-container > tbody > tr > td { padding: 8px 6px !important; }",
  "  .em-dense-content > tbody > tr > td { padding: 20px 16px !important; }",
  "  .em-band > tbody > tr > td { padding: 12px 20px !important; }",
  "  .eh > tbody > tr > td { padding: 20px !important; }",
  "  .eh-plain > tbody > tr > td { padding: 24px 20px 0 20px !important; }",
  "  .em-body-card > tbody > tr > td { padding: 20px !important; }",
  // A thumb's button: the card's whole width.
  "  .em-button { display: block !important; }",
  "  .qa-stamp-value { white-space: normal !important; }",
  "}",
  "@media only screen and (max-width: 350px) {",
  "  .em-band > tbody > tr > td { padding: 12px 16px !important; }",
  "  .em-body-card > tbody > tr > td, .eh > tbody > tr > td { padding: 16px !important; }",
  "  .qa-stamp { padding: 16px 14px !important; }",
  "  .qa-stamp-value { font-size: 26px !important; line-height: 30px !important; }",
  "}",
].join("\n");

/**
 * Shared email layout with PERM Tracker branding.
 * Wraps all email templates with consistent header, footer, and styling.
 */
export function EmailLayout({
  previewText,
  hero,
  children,
  stopLink,
  settingsUrl = `${SITE_URL}${NOTIFICATION_SETTINGS_PATH}`,
  settingsLabel = "Manage notification settings",
  footerText,
  hideSettingsLink = false,
  footerExtra,
  dense = false,
}: EmailLayoutProps) {
  return (
    <Html>
      <Head>
        <meta name="color-scheme" content="light dark" />
        <meta name="supported-color-schemes" content="light dark" />
        <style>{DARK_MODE_STYLES}</style>
        <style>{RESPONSIVE_STYLES}</style>
      </Head>
      <Preview>{previewText}</Preview>
      <Body className="em-body" style={styles.body}>
        <Container
          className={dense ? "em-container em-dense-container" : "em-container"}
          style={styles.container}
        >
          {/* Header */}
          <Section className="em-header em-band" style={styles.header}>
            <Text style={styles.logo}>
              <span className="em-logo-perm" style={styles.logoPerm}>PERM</span>{" "}
              <span className="em-text" style={styles.logoTracker}>Tracker</span>
            </Text>
          </Section>

          {hero ? <EmailHero {...hero} /> : null}

          {/* Main content */}
          <Section
            className={dense ? "em-content em-dense-content" : "em-content em-body-card"}
            style={styles.content}
          >
            {children}
          </Section>

          {/* Footer */}
          <Section style={styles.footer}>
            <Text className="em-text-secondary" style={styles.footerText}>
              <EmailKeepWhole>
                {footerText || "You\u0027re receiving this email because you have notifications enabled for your PERM Tracker account."}
              </EmailKeepWhole>
            </Text>
            {/* What the reader can turn off, then the site's own links: two rows, so a phone never strands one of them. */}
            {stopLink || !hideSettingsLink ? (
              <Text className="em-text-secondary" style={styles.footerLinks}>
                {stopLink ? <FooterLink href={stopLink.href}>{stopLink.label}</FooterLink> : null}
                {stopLink && !hideSettingsLink ? " " : null}
                {hideSettingsLink ? null : <FooterLink href={settingsUrl}>{settingsLabel}</FooterLink>}
              </Text>
            ) : null}
            <Text className="em-text-secondary" style={styles.footerLinks}>
              <FooterLink href={SITE_URL}>Open PERM Tracker</FooterLink>{" "}
              <FooterLink href={`${SITE_URL}/privacy`}>Privacy</FooterLink>{" "}
              <FooterLink href={`${SITE_URL}/terms`}>Terms</FooterLink>
            </Text>
            {footerExtra ? <Section style={{ marginBottom: "12px" }}>{footerExtra}</Section> : null}
            <Text className="em-footer-muted" style={styles.copyright}>
              {`PERM Tracker, ${POSTAL_ADDRESS}`}
            </Text>
            <Text className="em-footer-muted" style={styles.copyright}>
              &copy; {`${new Date().getFullYear()} PERM Tracker`}. All rights
              reserved.
            </Text>
          </Section>
        </Container>
      </Body>
    </Html>
  );
}

function FooterLink({ href, children }: { href: string; children: string }) {
  return (
    <Link href={href} className="em-link" style={styles.footerLink}>
      {children}
    </Link>
  );
}

/**
 * Inline styles for email client compatibility.
 * Email clients don’t support external CSS or most modern CSS features.
 */
const styles = {
  body: {
    // Deliberately no `backgroundColor`. See the .em-body note above: an inline
    // value here is copied onto an unclassed <td> that paints over the body and
    // defeats the dark-mode rule entirely.
    fontFamily:
      '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif',
    margin: "0",
    padding: "0",
  },
  container: {
    maxWidth: "600px",
    margin: "0 auto",
    padding: "20px 12px",
  },
  // A black band with the lime mark: the solid header the emails have always had.
  header: {
    backgroundColor: "#000001",
    padding: "12px 24px",
    border: "2px solid #000001",
  },
  logo: {
    margin: "0",
    fontSize: "18px",
    lineHeight: "24px",
    fontWeight: "700" as const,
    letterSpacing: "-0.02em",
  },
  logoPerm: {
    // The brand lime from globals.css (`--primary`): 10.7:1 on the black band.
    color: "#2ECC40",
  },
  logoTracker: {
    color: "#fffffe",
  },
  content: {
    backgroundColor: "#fffffe",
    padding: "24px",
    border: "2px solid #000001",
    borderTop: "none",
  },
  footer: {
    padding: "16px 12px 8px 12px",
    textAlign: "center" as const,
  },
  footerText: {
    // Measured on `.em-body` (#f4f4f5): the previous #71717a was 4.40:1, just
    // under the floor, and the copyright's #a1a1aa was 2.33:1. These are the
    // only footer-local styles, so this affects the footer of every template
    // and nothing else.
    color: "#5F5F67",
    fontSize: "14px",
    lineHeight: "20px",
    margin: "0 0 4px 0",
  },
  footerLinks: {
    color: "#5F5F67",
    fontSize: "14px",
    // Each link's own padded box (18px text + 26px) is the 44px row; a taller
    // line-height on top of it doubled the gap when the row wrapped on a phone.
    lineHeight: "18px",
    margin: "0",
  },
  footerLink: {
    color: "#5F5F67",
    textDecoration: "underline",
    /*
     * Measured at an 18px box with a 9.8px gap to its neighbour, which misses
     * the 44px house floor AND WCAG 2.5.8's 24px spacing exception on the
     * horizontal axis. These sit two or three to a row, so they
     * are a genuine cluster of adjacent targets rather than links inside a
     * sentence.
     *
     * `inline-block` is what puts the padding inside the hit box: the hit area
     * of an inline non-replaced element follows its font-size-derived content
     * box, so a taller line-height alone would look bigger and still be 18px
     * to a thumb. 13px top and bottom takes the box to 44px; 8px each side
     * takes the horizontal pitch past 24px.
     */
    display: "inline-block",
    padding: "13px 8px",
    // A label breaks between links, never inside one; the padding is the separator.
    whiteSpace: "nowrap" as const,
  },
  copyright: {
    // Quieter than the links above it (5.76:1) and still over the floor.
    color: "#6B6B74",
    fontSize: "14px",
    lineHeight: "20px",
    margin: "0",
  },
} as const;
