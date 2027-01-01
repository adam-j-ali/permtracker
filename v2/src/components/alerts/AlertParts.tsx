import { CheckCircleIcon, CaretDownIcon } from "@phosphor-icons/react/ssr";
import { useEffect, useRef, type ReactNode } from "react";

import { AccountOffer } from "@/components/alerts/AccountOffer";
import { useOwnAddress } from "@/components/alerts/useOwnAddress";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { OpenMailbox } from "@/components/ui/open-mailbox";
import type { CarriedNumber } from "@/lib/carriedCase";
import { mailboxOf } from "@/lib/mailbox";
import { MAIL_KINDS } from "@/lib/mailKinds";
import type { ReplyKind } from "@/lib/alertReply";
import { cn } from "@/lib/utils";
import { EMAIL_MAX } from "@convex/lib/emailShape";


/**
 * The parts every alert form shares (case, queue month, bulletin, employer):
 * the email box, the note under the form, the opt-in boxes and the line that
 * replaces the form once it's sent. One wording and one look for all four,
 * named from the shared email list, so the forms can't drift apart.
 */

/** The email box. 16px text at every width, so a phone never zooms in. */
export function EmailField({
  id,
  value,
  onChange,
  describedBy,
  invalid,
  className,
}: {
  id: string;
  value: string;
  onChange: (value: string) => void;
  describedBy?: string;
  invalid?: boolean;
  className?: string;
}) {
  // A signed-in reader's own proved address is filled in once, if the box is still empty.
  const own = useOwnAddress();
  const offered = useRef(false);
  useEffect(() => {
    if (!own || offered.current) return;
    offered.current = true;
    if (!value) onChange(own);
  }, [own, value, onChange]);
  return (
    <input
      maxLength={EMAIL_MAX}
      id={id}
      type="email"
      name="email"
      required
      value={value}
      onChange={(e) => onChange(e.target.value)}
      placeholder="you@example.com"
      autoComplete="email"
      aria-describedby={describedBy}
      aria-invalid={invalid ? true : undefined}
      className={cn(
        "h-12 w-full min-w-0 border-2 border-foreground bg-card px-3 text-base text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2",
        className,
      )}
    />
  );
}

/**
 * The note under an alert form. Fixed text on every render, never a message
 * that depends on the address: a reply that varied would tell a stranger
 * whether an address is signed up. The rest of the rules (one email a day for
 * filing-month and bulletin alerts, one confirmation every 10 minutes) are said once the form
 * has been sent, which is when they apply. `inAccount`: the form sits on the reader's own signed-in page.
 */
export function AlertNote({ limit, id, className, inAccount = false }: { limit?: string; id?: string; className?: string; inAccount?: boolean }) {
  const own = useOwnAddress();
  return (
    <p data-next-step id={id} className={cn("text-sm leading-relaxed text-muted-foreground", className)}>
      {own
        ? "Your account\u2019s own address starts at once; any other address confirms by email first. "
        : `${inAccount ? "" : "No account needed. "}You confirm by email first, and `}
      {own ? "Every email has a link that turns it off." : "every email has a link that turns it off."}
      {limit ? ` ${limit}` : ""}
    </p>
  );
}

/** The last row of a form that asks one address: the box, the button beside it, and under them the note or what went wrong. */
export function AlertSend({ id, email, onEmail, error, sending, cta, button }: {
  id: string;
  email: string;
  onEmail: (value: string) => void;
  /** What went wrong, in the form's own words; null shows the note. */
  error: string | null;
  sending: boolean;
  /** The button's name in the click count. */
  cta: string;
  button: string;
}) {
  return (
    <div className="mt-4">
      <Label htmlFor={id}>Your email address</Label>{" "}
      <div className="mt-2 flex flex-col gap-3 sm:flex-row">
        <EmailField id={id} value={email} onChange={onEmail} describedBy={`${id}-note`} invalid={error !== null} className="sm:max-w-sm" />{" "}
        <Button type="submit" size="lg" loading={sending} data-ph-capture-attribute-cta={cta} className="shrink-0">
          {button}
        </Button>
      </div>{" "}
      {error ? (
        <p id={`${id}-note`} className="mt-3 text-sm font-semibold text-data-warn-ink" role="alert">
          {error}
        </p>
      ) : (
        <AlertNote id={`${id}-note`} className="mt-3" />
      )}
    </div>
  );
}

/**
 * What replaces a form once it's sent: the server's own words, verbatim (they
 * are the same for every address on purpose), then the fixed rules.
 */
export function AlertDone({ message, kind = "sent", email, carry, onFix, className }: {
  message: string;
  kind?: ReplyKind;
  /** The address the form just used: it's named, and a free account for it is offered under the line. */
  email?: string;
  /** Takes the form back to the address box, for one that was typed wrong. */
  onFix?: () => void;
  /** The number the form just followed, when it can be a step on the person's road: the offer carries it through
   *  sign-up ("Save it to my road"). */
  carry?: CarriedNumber | null;
  className?: string;
}) {
  const queued = kind === "queued";
  const address = email?.trim();
  if (kind === "started") {
    return (
      <p role="status" aria-live="polite" className={cn("flex items-start gap-2 text-base leading-relaxed text-soft", className)}>
        <CheckCircleIcon className="mt-1 size-5 shrink-0 text-data-good-ink" weight="fill" aria-hidden="true" />{" "}
        <b className="font-semibold text-foreground">{message}</b>
      </p>
    );
  }
  const done = (
    <p role="status" aria-live="polite" className={cn("flex items-start gap-2 text-base leading-relaxed text-soft", !email && className)}>
      <CheckCircleIcon className="mt-1 size-5 shrink-0 text-data-good-ink" weight="fill" aria-hidden="true" />{" "}
      <span>
        <b className="font-semibold text-foreground">{message}</b>{" "}
        {queued ? "Confirm it when it arrives. The alert starts once you do." : "The alert starts once you confirm."}
        {address ? null : " Nothing within 10 minutes? Look in Spam, then send it again."}
      </span>
    </p>
  );
  if (!address) return done;
  // A queued email isn't in any mailbox yet, so the button to one waits for the ones that are.
  const box = queued ? null : mailboxOf(address);
  return (
    <div className={className}>
      {done}{" "}
      <p className="mt-2 text-base leading-relaxed text-soft">
        The confirmation goes to <b data-private className="break-words font-semibold text-foreground">{address}</b>.{" "}
        {onFix ? (
          <button type="button" onClick={onFix} className="link inline-flex min-h-11 items-center font-semibold">
            Wrong address? Change the address
          </button>
        ) : null}
      </p>{" "}
      {queued ? null : (
        <>
          <OpenMailbox address={address} className="mt-3" />{" "}
          <p className="mt-2 text-sm text-soft">Nothing within 10 minutes? Send it again then.</p>
        </>
      )}{" "}
      <AccountOffer email={address} carry={carry ?? null} quiet={box !== null} className="mt-5 border-t-2 border-border pt-4" />
    </div>
  );
}

const OPT_IN_TEXT = {
  newsletter: `The ${MAIL_KINDS.newsletter.name.toLowerCase()}, ${MAIL_KINDS.newsletter.when}: DOL's queue, visa bulletin moves, USCIS times and new rules.`,
  news: `${MAIL_KINDS.news.name}, now and then.`,
} as const;

/**
 * One tick box and its words, as every alert form draws it: the opt-ins below, and a form's own choice (the
 * employer follow's "every case").
 */
export function TickRow({
  id,
  checked,
  onChange,
  className,
  children,
}: {
  id: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  className?: string;
  children: ReactNode;
}) {
  // The whole row is the label and at least 44px tall: a one-line row on a
  // 390px phone had been a 23px target. No negative margin: two boxes sit 12px
  // apart, and stretched hit areas would overlap.
  return (
    <label htmlFor={id} className={cn("flex min-h-11 cursor-pointer items-start gap-2.5 py-2.5", className)}>
      <input
        id={id}
        type="checkbox"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        // `tick-box` (globals.css) fills the ticked box lime and draws its tick.
        className="tick-box mt-0.5 size-5 shrink-0 cursor-pointer appearance-none border border-input bg-card focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      />{" "}
      <span className="text-sm leading-relaxed text-soft">{children}</span>
    </label>
  );
}

export function OptInBox({
  id,
  kind,
  checked,
  onChange,
  className,
  label,
}: {
  id: string;
  kind: "newsletter" | "news";
  checked: boolean;
  onChange: (checked: boolean) => void;
  className?: string;
  /** The row's own words, for a box that adds the list `kind` names for a stated reason. */
  label?: string;
}) {
  return (
    <TickRow id={id} checked={checked} onChange={onChange} className={className}>
      {label ?? OPT_IN_TEXT[kind]}
    </TickRow>
  );
}

/**
 * The two opt-in boxes, folded under one line. Both are off unless ticked and
 * ride the same confirmation as the alert, so folding them hides no consent:
 * it only keeps the form to one box and one button.
 */
export function OptInFold({
  id,
  news,
  newsletter,
  onNews,
  onNewsletter,
  className,
}: {
  id: string;
  news: boolean;
  newsletter: boolean;
  onNews: (checked: boolean) => void;
  onNewsletter: (checked: boolean) => void;
  className?: string;
}) {
  const ticked = (news ? 1 : 0) + (newsletter ? 1 : 0);
  return (
    <details className={cn("group", className)}>
      <summary className="inline-flex min-h-11 cursor-pointer list-none items-center gap-1.5 text-sm font-semibold text-soft hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring [&::-webkit-details-marker]:hidden">
        <CaretDownIcon className="size-3.5 shrink-0 fold-caret" weight="bold" aria-hidden="true" />{" "}
        Other emails{ticked > 0 ? ` (${ticked} added)` : ""}
      </summary>{" "}
      <div className="space-y-3 pb-1 pl-5">
        <OptInBox id={`${id}-newsletter`} kind="newsletter" checked={newsletter} onChange={onNewsletter} />{" "}
        <OptInBox id={`${id}-news`} kind="news" checked={news} onChange={onNews} />{" "}
        <p className="text-sm text-muted-foreground">Off unless you tick them. The same confirmation covers them.</p>
      </div>
    </details>
  );
}
