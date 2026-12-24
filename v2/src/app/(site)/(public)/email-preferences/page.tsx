import type { Metadata } from "next";
import { Fragment } from "react";
import Link from "next/link";
import {
  ArrowRightIcon,
  ArrowsClockwiseIcon,
  BellRingingIcon,
  BuildingsIcon,
  CalendarCheckIcon,
  CalendarDotsIcon,
  GridFourIcon,
  EnvelopeSimpleIcon,
  FileMagnifyingGlassIcon,
  HourglassIcon,
  HourglassMediumIcon,
  IdentificationCardIcon,
  ListChecksIcon,
  MegaphoneIcon,
  NewspaperIcon,
  ScalesIcon,
  PowerIcon,
  SealCheckIcon,
} from "@phosphor-icons/react/ssr";
import type { Icon } from "@phosphor-icons/react";

import { PrefsRequestForm } from "@/components/prefs/PrefsRequestForm";
import { AlertLanesFigure } from "@/components/marketing/PageFigures";
import {
  ACCOUNT_KINDS,
  MAIL_KINDS,
  MAIL_RULES,
  NOTIFICATION_SETTINGS_PATH,
  SUBSCRIBER_KINDS,
  type MailKindId,
} from "@/lib/mailKinds";
import { openGraphBase } from "@/lib/openGraphBase";
import { withSocialCard } from "@/lib/socialCard";
import { keepWhole } from "@/components/ui/keep-whole";
import { PAGE_TITLE } from "@/lib/pageTitle";
import { ListPages } from "@/components/ui/list-pages";
import { PagePicture } from "@/components/ui/page-picture";

/**
 * Everything PERM Tracker emails, and the one link that turns it off.
 *
 * The alerts each carry their own unsubscribe link, and nothing else let a
 * person see what an address gets across all of them. This page requests the
 * preferences link (served by Convex at /prefs) and lists every kind of email
 * from the shared list in convex/lib/mailKinds.ts, the same names the emailed
 * page and Settings use. Turning something on always happens on the page that
 * owns it, never from a link.
 */

export const metadata: Metadata = withSocialCard({
  title: "Email Preferences",
  description:
    "See everything PERM Tracker emails you, from case and queue alerts to the weekly digest, and turn any of it off with one link.",
  alternates: {
    canonical: "/email-preferences",
  },
  openGraph: {
    ...openGraphBase,
    title: "Email Preferences",
    description: "See everything PERM Tracker emails you, from case and queue alerts to the weekly digest, and turn any of it off with one link.",
    url: "/email-preferences",
  },
}, "email-preferences");

const KIND_ICONS: Record<MailKindId, Icon> = {
  case: FileMagnifyingGlassIcon,
  uscis: IdentificationCardIcon,
  queue: HourglassIcon,
  bulletin: CalendarCheckIcon,
  employer: BuildingsIcon,
  block: GridFourIcon,
  month: CalendarDotsIcon,
  posted: HourglassMediumIcon,
  policy: ScalesIcon,
  newsletter: NewspaperIcon,
  news: MegaphoneIcon,
  reminders: BellRingingIcon,
  updates: ArrowsClockwiseIcon,
  digest: ListChecksIcon,
};

const RULE_ICONS: readonly Icon[] = [SealCheckIcon, EnvelopeSimpleIcon, PowerIcon];

/** The kinds this page offers: every kind a subscriber can hold (the filing month follow since its line shipped, Dec 14 2026). */
const LISTED_KINDS = SUBSCRIBER_KINDS;

function KindTile({ id }: { id: MailKindId }) {
  const kind = MAIL_KINDS[id];
  const Glyph = KIND_ICONS[id];
  return (
    <li className="flex flex-col bg-tint p-5 border-2 shadow-hard-sm border-border">
      <div className="flex items-start justify-between gap-3">
        <Glyph aria-hidden="true" className="size-6 shrink-0 text-primary-text" />{" "}
        <span className="text-sm text-muted-foreground border-2 px-2 py-0.5 border-border">{kind.when}</span>
      </div>{" "}
      <h4 className="mt-4 font-heading text-lg font-bold">{kind.name}</h4>{" "}
      <p className="mt-1 flex-1 text-base leading-relaxed text-soft">{keepWhole(kind.what)}</p>{" "}
      <Link
        href={kind.start.href}
        className="link group mt-4 inline-flex min-h-[44px] items-center gap-2 self-start text-sm"
      >
        {keepWhole(kind.start.label)}{" "}
        <ArrowRightIcon aria-hidden="true" className="size-4 transition-transform motion-safe:group-hover:translate-x-0.5" />
      </Link>
    </li>
  );
}

function KindGroup({ title, ids, listId }: { title: string; ids: readonly MailKindId[]; listId: string }) {
  return (
    <>
      <h3 className="mt-10 font-heading text-xl font-bold">{title}</h3>{" "}
      <ul id={listId} className="mt-4 grid scroll-mt-24 grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3 [&>*]:min-w-0">
        {ids.map((id) => (
          /* Keyed Fragment with a real space: mapped siblings otherwise read
             as one glued run to anything that extracts the text. */
          <Fragment key={id}>
            {" "}
            <KindTile id={id} />
          </Fragment>
        ))}
      </ul>{" "}
      {/* A phone takes the kinds four at a time; every one stays in the page. */}
      <ListPages listId={listId} total={ids.length} perPage={ids.length} phonePerPage={4} paramKey={listId} noun="kinds" />
    </>
  );
}

export default function EmailPreferencesPage() {
  return (
    <div className="mx-auto max-w-6xl px-4 py-12 sm:px-8 sm:py-16">
      <PagePicture name="email" />{" "}
      <h1 className={PAGE_TITLE}>
        Your email preferences
      </h1>{" "}
      <p className="mt-4 max-w-2xl text-lg leading-relaxed text-soft">
        See everything PERM Tracker sends you, and turn any of it off.
      </p>

      <div className="mt-10 grid grid-cols-1 items-start gap-8 lg:grid-cols-12 [&>*]:min-w-0">
        <div className="lg:col-span-7">
          <PrefsRequestForm />
        </div>{" "}
        {/* Beside the form: a reader deciding whether to give an address
            wants to see what arrives. */}
        <figure className="m-0 bg-tint p-5 lg:col-span-5 border-2 shadow-hard-sm border-border">
          <AlertLanesFigure className="text-foreground" />{" "}
          <figcaption className="mt-3 border-t-2 border-border pt-3 text-sm font-semibold text-muted-foreground">
            One email per change. Nothing while nothing changes.
          </figcaption>
        </figure>
      </div>

      <ul className="mt-10 grid grid-cols-1 gap-5 sm:grid-cols-3 [&>*]:min-w-0">
        {MAIL_RULES.map((rule, i) => {
          const Glyph = RULE_ICONS[i] ?? SealCheckIcon;
          return (
            <Fragment key={rule.title}>
              {" "}
              <li className="flex gap-3 border-t-3 border-border pt-4">
                {/* Green ink, not lime: lime is the page's one action, the form's button. */}
                <Glyph aria-hidden="true" className="size-7 shrink-0 text-primary-text" weight="bold" />{" "}
                <div>
                  <p className="font-heading font-bold">{keepWhole(rule.title)}</p>{" "}
                  <p className="mt-1 text-base text-soft">{rule.body}</p>
                </div>
              </li>
            </Fragment>
          );
        })}
      </ul>

      <section aria-labelledby="kinds-heading" className="mt-16">
        <h2 id="kinds-heading" className="font-heading text-2xl font-bold sm:text-3xl">
          What you can get
        </h2>{" "}
        <KindGroup title="No account needed" ids={LISTED_KINDS} listId="alerts" />{" "}
        <KindGroup title="With an account" ids={ACCOUNT_KINDS} listId="account" />
        <p className="mt-6 text-base text-soft">
          Signed in? Everything sent to your address, alerts included, is in{" "}
          <Link
            href={NOTIFICATION_SETTINGS_PATH}
            className="link"
          >
            notification settings
          </Link>
          .
        </p>
      </section>
    </div>
  );
}
