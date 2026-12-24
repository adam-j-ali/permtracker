import { CheckCircleIcon, CaretDownIcon } from "@phosphor-icons/react/ssr";
import type { ReactNode } from "react";

import { AccountOffer } from "@/components/alerts/AccountOffer";
import type { CarriedNumber } from "@/lib/carriedCase";
import { MAIL_KINDS } from "@/lib/mailKinds";
import { cn } from "@/lib/utils";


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
  return (
    <input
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
  return (
    <p id={id} className={cn("text-sm leading-relaxed text-muted-foreground", className)}>
      {inAccount ? "" : "No account needed. "}You confirm by email first, and every email has a link that turns it off.{limit ? ` ${limit}` : ""}
    </p>
  );
}

/**
 * What replaces a form once it's sent: the server's own words, verbatim (they
 * are the same for every address on purpose), then the fixed rules.
 */
export function AlertDone({ message, queued, email, carry, className }: {
  message: string;
  queued?: boolean;
  /** The address the form just used: with one, a free account for it is offered under the line. */
  email?: string;
  /** The number the form just followed, when it can be a step on the person's road: the offer carries it through
   *  sign-up ("Save it to my road"). */
  carry?: CarriedNumber | null;
  className?: string;
}) {
  const done = (
    <p role="status" aria-live="polite" className={cn("flex items-start gap-2 text-base leading-relaxed text-soft", !email && className)}>
      <CheckCircleIcon className="mt-1 size-5 shrink-0 text-data-good-ink" weight="fill" aria-hidden="true" />{" "}
      <span>
        <b className="font-semibold text-foreground">{message}</b>{" "}
        {queued ? "Confirm it when it arrives. The alert starts once you do." : "The alert starts once you confirm."} No
        email within 10 minutes? Try again then.
      </span>
    </p>
  );
  const address = email?.trim();
  if (!address) return done;
  return (
    <div className={className}>
      {done}{" "}
      <AccountOffer email={address} carry={carry ?? null} />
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
        <CaretDownIcon className="size-3.5 shrink-0 group-open:rotate-180 transition-transform duration-200 motion-reduce:transition-none" weight="bold" aria-hidden="true" />{" "}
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
