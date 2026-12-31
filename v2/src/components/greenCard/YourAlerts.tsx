"use client";

import { Fragment, type ReactNode } from "react";
import Link from "next/link";
import { IntentLink } from "@/components/ui/intent-link";
import { ArrowRightIcon, BellIcon, DeviceMobileIcon, EnvelopeSimpleIcon, TelegramLogoIcon } from "@phosphor-icons/react";

import { api } from "@convex/_generated/api";
import { hasNoGreenCard, type NoGreenCardBasis } from "@convex/lib/perm/greenCard";
import { useFirstQuery } from "@/components/app/FirstReads";
import { ReceiptAlertControl } from "@/components/receipts/ReceiptParts";
import { BrandMark } from "@/components/ui/brand-mark";
import { KeepWhole, keepWhole } from "@/components/ui/keep-whole";
import { homeAlertsFrom } from "@/lib/greenCard/build";
import { channelWords, type HomeAlert } from "@/lib/greenCard/home";
import { cn } from "@/lib/utils";
import { SECTION_TITLE } from "@/lib/pageTitle";

/** One alert as a chip: what it follows, and each channel that reaches the person, lit when on. */
function AlertChip({ a }: { a: HomeAlert }) {
  const channels = [
    { on: a.email, Icon: EnvelopeSimpleIcon, name: "Email" },
    { on: a.phone, Icon: DeviceMobileIcon, name: "Phone" },
    { on: a.telegram, Icon: TelegramLogoIcon, name: "Telegram" },
  ];
  return (
    <li className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 bg-tint px-4 py-3 [&>*]:min-w-0">
      {/* An alert is named by what it follows: a receipt or case number, an employer. */}
      <Link href={a.href} className="link inline-flex min-h-11 items-center font-semibold" data-private>
        <KeepWhole>{a.label}</KeepWhole>
      </Link>{" "}
      <span className="flex items-center gap-2 text-sm text-muted-foreground">
        <span aria-hidden="true" className="flex items-center gap-1">
          {channels.map(({ on, Icon, name }) =>
            // Telegram's own mark when it's on; the plain icon, faded like the others, when it's off.
            on && name === "Telegram" ? (
              <BrandMark key={name} brand="telegram" />
            ) : (
              <Icon key={name} weight={on ? "fill" : "regular"} className={cn("size-4", on ? "text-foreground" : "opacity-40")} />
            ),
          )}
        </span>{" "}
        <span>{channelWords(a)}</span>
      </span>
    </li>
  );
}

const WORDS = ["No", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten", "Eleven", "Twelve"];

/**
 * The one line the alerts fold behind: how many are on, in words, any still waiting to be turned on, and by name each
 * that follows something "Your numbers" doesn't show (an employer, a bulletin line): the first two, then how many more.
 */
export function alertsLine(alerts: readonly HomeAlert[], numbers: readonly { number: string }[]): string {
  const word = (n: number) => WORDS[n] ?? String(n);
  const on = alerts.filter((a) => a.email || a.phone || a.telegram).length;
  const off = alerts.length - on;
  const count =
    on === 0
      ? `${word(off)} ${off === 1 ? "alert" : "alerts"} not on yet`
      : `${word(on)} ${on === 1 ? "alert" : "alerts"} on${off > 0 ? `, ${word(off).toLowerCase()} not on yet` : ""}`;
  const others = alerts.filter((a) => !numbers.some((n) => a.label.endsWith(` ${n.number}`)));
  if (others.length === 0) return count;
  const named = others.slice(0, 2).map((a) => a.label);
  if (others.length > 2) named.push(`and ${word(others.length - 2).toLowerCase()} more`);
  return `${count}, ${others.length < alerts.length ? "also for" : "for"} ${named.join("; ")}`;
}

/** A line with each DOL case number in it kept on one line: a browser breaks one after any hyphen. */
export function wholeNumbers(line: string): ReactNode {
  return line.split(/((?:JO-)?[A-Z]-\d{3}-\d{5}-\d{6})/).map((part, i) =>
    i % 2 === 1 ? (
      <span key={i} className="whitespace-nowrap">
        {part}
      </span>
    ) : (
      <Fragment key={i}>{keepWhole(part)}</Fragment>
    ),
  );
}

/** Everything the account follows, or how a follow starts when there's none: the list under "Your alerts". */
export function AlertList({ alerts, dolRoad, offNumbers = false }: { alerts: readonly HomeAlert[]; dolRoad: boolean; /** "Your numbers" on this page holds one whose email is off. */ offNumbers?: boolean }) {
  if (alerts.length > 0) {
    return (
      <ul className="mt-4 space-y-2">
        {alerts.map((a) => (
          <AlertChip key={a.label} a={a} />
        ))}
      </ul>
    );
  }
  return (
    <div className="mt-4 bg-tint p-5">
      <p className="flex gap-3 text-base leading-relaxed">
        <BellIcon aria-hidden="true" weight="bold" className="mt-1 size-5 shrink-0" />{" "}
        <KeepWhole>
          {offNumbers
            ? "None of your numbers email you yet. Open one under Your numbers to turn its email on."
            : dolRoad
              ? "Nothing yet. A USCIS receipt you add can email you each time its status changes, and a PERM " +
                "case you save with its number is watched at DOL."
              : "Nothing yet. A USCIS receipt you add can email you each time its status changes."}
        </KeepWhole>
      </p>{" "}
      <p className="mt-1 flex flex-wrap gap-x-6 pl-8 text-base">
        {offNumbers ? (
          <a href="#your-numbers" className="link inline-flex min-h-11 items-center font-semibold">
            Go to your numbers
          </a>
        ) : null}{" "}
        <Link href="/settings?tab=notifications" className="link inline-flex min-h-11 items-center">
          Your alert settings
        </Link>
      </p>
    </div>
  );
}

/**
 * The form a road with no green card at its end waits on, where USCIS posts its time on a page of ours: that page has
 * the follow of the posted time (PostedFollowForm). A K-1's I-129F has no such page.
 */
export const POSTED_FORM: Readonly<Partial<Record<NoGreenCardBasis, string>>> = {
  tps: "I-821",
  daca: "I-821D",
  n400: "N-400",
  i751: "I-751",
  o1: "I-129",
  opt: "I-765",
  h4: "I-765",
};

/** A form's page, at the email follow of its posted time. */
export const postedFollowHref = (form: string) => `/uscis-processing-times/${form.toLowerCase()}#posted-follow`;

/**
 * "Your alerts" for someone the green card home isn't drawn for (WaitingHome): a TPS, DACA or naturalization case, or
 * any other road with no green card at its end. The same list the green card home holds, each saved receipt that has no
 * alert yet with its one-click start (`cases`: the account's own, never the sample), and where to follow the time USCIS posts for the form and policy changes.
 */
export function RoadAlerts({ cases }: { cases: readonly { _id: string; caseBasis?: unknown }[] }) {
  const prefs = useFirstQuery(api.emailPrefs.mine);
  const list = useFirstQuery(api.caseReceipts.mine);
  // Drawn before these are read, it would say "Nothing yet" for a moment.
  if (prefs === undefined || list === undefined) return null;
  const alerts = homeAlertsFrom(prefs);
  const own = new Set(cases.map((c) => c._id));
  // A receipt USCIS has decided has nothing left to email about.
  const quiet = (list?.receipts ?? []).filter((r) => own.has(r.caseId) && r.watch.state !== "on" && !r.days.approved && !r.days.denied);
  const forms = [...new Set(cases.filter((c) => hasNoGreenCard(c)).flatMap((c) => POSTED_FORM[c.caseBasis as NoGreenCardBasis] ?? []))];
  return (
    <section aria-labelledby="your-alerts">
      <h2 id="your-alerts" className={SECTION_TITLE}>
        Your alerts
      </h2>{" "}
      {alerts.length > 0 || quiet.length === 0 ? <AlertList alerts={alerts} dolRoad={false} /> : null}{" "}
      {quiet.length > 0 ? (
        <ul className="mt-4 space-y-2">
          {quiet.map((r) => (
            <li key={r.receipt} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-2 border-border bg-card px-4 py-3 [&>*]:min-w-0">
              <span className="text-base font-semibold">
                <KeepWhole>{r.form}</KeepWhole>{" "}
                <span className="font-mono text-sm" data-private>
                  {r.receipt}
                </span>
              </span>{" "}
              <ReceiptAlertControl item={r} canWatch={list?.canWatch ?? false} />
            </li>
          ))}
        </ul>
      ) : null}{" "}
      <ul className="mt-3">
        {[
          ...forms.map((f) => ({ href: postedFollowHref(f), text: `An email when USCIS posts a new time for the ${f}` })),
          { href: "/policy-changes", text: "An email when a policy changes" },
        ].map((l) => (
          <li key={l.href}>
            <IntentLink href={l.href} className="link inline-flex min-h-11 items-center gap-1">
              <KeepWhole>{l.text}</KeepWhole> <ArrowRightIcon aria-hidden="true" weight="bold" className="size-4 shrink-0" />
            </IntentLink>
          </li>
        ))}
      </ul>
    </section>
  );
}
