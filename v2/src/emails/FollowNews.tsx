/**
 * News about one thing a person follows, for the follows that write their own sentences: a filing month reached, a
 * new posted processing time, a policy change, a receipt block, and an API account's paused webhook.
 *
 * One shape for all of them: what happened in large type, the before and after or the counts drawn where there are
 * any, the sender's own sentences, one button, what to read next, and how to stop. The senders build these props beside
 * their plain text (`monthMail`, `postedMail`, `policyMail`, `blockMail`, `dayMovesMail`, `pauseMail`), from the same
 * words, so the two parts carry the same facts and links.
 */
import { Link } from "react-email";
import * as React from "react";

import { BAR_FILL, BarList, EmailLayout, ItemList, LineLink, MainButton, Para, PartTitle, Small, StatusRail, STATUS_BLOCK } from "./components";
import type { HeroTint } from "./components";
import type { CaseStatusTint } from "../lib/statusTone";

interface NewsLink {
  href: string;
  label: string;
}

export interface FollowNewsProps {
  preview: string;
  /** The one thing that happened. */
  title: string;
  line?: string;
  tint?: HeroTint;
  /** A figure before and after. */
  change?: { was: string; wasLabel: string; now: string; nowLabel?: string; tint: CaseStatusTint };
  lines?: readonly string[];
  bars?: { title: string; rows: readonly { label: string; share: number; fill: keyof typeof BAR_FILL }[] };
  /** Several things that happened, under a heading each when they belong to different follows. */
  parts?: readonly {
    title?: string;
    items: readonly { tint?: CaseStatusTint; over?: string; title: string; href?: string; body?: string }[];
    link?: NewsLink;
  }[];
  button?: NewsLink;
  small?: readonly string[];
  next?: readonly NewsLink[];
  /** Why this email came, in the footer. */
  why: string;
  /** Each follow's own stop link. */
  stops?: readonly NewsLink[];
  prefsUrl?: string;
}

export function FollowNews({ preview, title, line, tint = "blue", change, lines = [], bars, parts = [], button, small = [], next = [], why, stops = [], prefsUrl }: FollowNewsProps) {
  const one = stops.length === 1 ? stops[0] : undefined;
  return (
    <EmailLayout
      previewText={preview}
      hero={{ title, line, tint }}
      footerText={why}
      stopLink={one ? { href: one.href, label: one.label } : undefined}
      footerExtra={stops.length > 1 ? stops.map((s) => <StopLine key={s.href} {...s} />) : undefined}
      hideSettingsLink={!prefsUrl}
      settingsUrl={prefsUrl}
      settingsLabel="Email preferences"
    >
      {change ? (
        <StatusRail fromStatus={change.was} toStatus={change.now} tint={change.tint} wasLabel={change.wasLabel} nowLabel={change.nowLabel} />
      ) : null}
      {lines.map((l) => (
        <Para key={l}>{l}</Para>
      ))}
      {bars ? <BarList title={bars.title} rows={bars.rows.map((r) => ({ ...r, fill: BAR_FILL[r.fill] }))} /> : null}
      {parts.map((p, i) => (
        <React.Fragment key={p.title ?? i}>
          {p.title ? <PartTitle>{p.title}</PartTitle> : null}
          <ItemList items={p.items.map(({ tint: edge, ...it }) => ({ ...it, mark: edge ? STATUS_BLOCK[edge].fill : undefined }))} />
          {p.link ? <LineLink href={p.link.href}>{p.link.label}</LineLink> : null}
        </React.Fragment>
      ))}
      {button ? <MainButton href={button.href}>{button.label}</MainButton> : null}
      {small.map((s) => (
        <Small key={s}>{s}</Small>
      ))}
      {next.length > 0 ? <PartTitle>Next</PartTitle> : null}
      {next.map((l) => (
        <LineLink key={l.href} href={l.href}>
          {l.label}
        </LineLink>
      ))}
    </EmailLayout>
  );
}

function StopLine({ href, label }: NewsLink) {
  return (
    <Link href={href} className="em-link" style={stopStyle}>
      {label}
    </Link>
  );
}

const stopStyle = {
  display: "block",
  color: "#5F5F67",
  fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif',
  fontSize: "14px",
  lineHeight: "20px",
  padding: "12px 4px",
  textAlign: "center" as const,
  textDecorationLine: "underline" as const,
};

FollowNews.PreviewProps = {
  preview: "The I-485 time went from 8 months to 9.5 months.",
  title: "USCIS posted a new time for the I-485",
  change: { was: "8 months", wasLabel: "November 20, 2026", now: "9.5 months", nowLabel: "December 24, 2026", tint: "aside" },
  button: { href: "https://permtracker.app/uscis-processing-times/i-485", label: "See every posting" },
  why: "You follow USCIS's posted time for the I-485.",
  stops: [{ href: "https://permtracker.app/prefs/unsubscribe?token=preview", label: "Stop these emails" }],
  prefsUrl: "https://permtracker.app/prefs?token=preview",
} satisfies FollowNewsProps;

export default FollowNews;
