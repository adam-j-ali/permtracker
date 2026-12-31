import type { Metadata } from "next";
import { Fragment } from "react";
import Link from "next/link";
import { IntentLink } from "@/components/ui/intent-link";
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
import { PAGE_TITLE, SECTION_TITLE } from "@/lib/pageTitle";
import { PagePicture } from "@/components/ui/page-picture";
import { PhoneFold } from "@/components/ui/phone-fold";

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

/** One kind of email: a row that opens on a phone, a card from 640px up. */
function KindRow({ id }: { id: MailKindId }) {
  const kind = MAIL_KINDS[id];
  const Glyph = KIND_ICONS[id];
  return (
    <li className="border-border px-4 max-sm:not-last:border-b-2 sm:border-2 sm:bg-tint sm:p-5 sm:shadow-hard-sm">
      <PhoneFold
        plain
        title={
          <span className="flex min-w-0 flex-1 items-center gap-3 py-3 sm:py-0">
            <Glyph aria-hidden="true" className="size-6 shrink-0 text-primary-text" />{" "}
            <span className="min-w-0">
              <h4 className="font-heading text-lg font-bold leading-tight">{kind.name}</h4>{" "}
              <span className="block text-sm text-muted-foreground">{kind.when}</span>
            </span>
          </span>
        }
      >
        <p className="text-base leading-relaxed text-soft sm:mt-3">{keepWhole(kind.what)}</p>{" "}
        <IntentLink href={kind.start.href} className="link group my-1 inline-flex min-h-[44px] items-center gap-2 text-sm">
          {keepWhole(kind.start.label)}{" "}
          <ArrowRightIcon aria-hidden="true" className="size-4 transition-transform motion-safe:group-hover:translate-x-0.5" />
        </IntentLink>
      </PhoneFold>
    </li>
  );
}

function KindGroup({ title, ids }: { title: string; ids: readonly MailKindId[] }) {
  return (
    <>
      <h3 className="mt-10 font-heading text-xl font-bold">{title}</h3>{" "}
      <ul className="mt-4 grid grid-cols-1 border-border max-sm:border-2 max-sm:bg-tint max-sm:shadow-hard-sm sm:grid-cols-2 sm:gap-5 lg:grid-cols-3 [&>*]:min-w-0">
        {ids.map((id) => (
          /* Keyed Fragment with a real space: mapped siblings otherwise read
             as one glued run to anything that extracts the text. */
          <Fragment key={id}>
            {" "}
            <KindRow id={id} />
          </Fragment>
        ))}
      </ul>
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
        <h2 id="kinds-heading" className={SECTION_TITLE}>
          What you can get
        </h2>{" "}
        <KindGroup title="No account needed" ids={SUBSCRIBER_KINDS} />{" "}
        <KindGroup title="With an account" ids={ACCOUNT_KINDS} />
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
