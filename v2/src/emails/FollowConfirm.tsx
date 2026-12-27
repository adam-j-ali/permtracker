/**
 * The confirmation for three follows that name themselves in a sentence: a filing month (convex/monthAlerts.ts), a
 * posted processing time (convex/postedAlerts.ts) and policy changes (convex/policyAlerts.ts). The sentence and the
 * promise are the sender's own, the same in the plain text.
 */
import { ConfirmEmail, Para, Picked } from "./components";
import type { EmailPicture } from "./components";

export interface FollowConfirmProps {
  kind: "month" | "posted" | "policy";
  /** "You asked PERM Tracker to email you when USCIS reaches I-765s filed online in October 2026." */
  asked: string;
  /** The parts of that sentence the reader chose, in its order: "I-765s", "online", "October 2026". */
  picks: readonly string[];
  /** What will come, and how often at most. */
  promise: string;
  /** Other follows the same click confirms, named. */
  also?: readonly string[];
  confirmUrl: string;
  /** The title and preview in place of the kind's own, for a follow its words don't fit. */
  title?: string;
  preview?: string;
}

const KINDS: Record<FollowConfirmProps["kind"], { title: string; line: string; picture: EmailPicture; preview: string }> = {
  month: {
    title: "Confirm your month alert",
    line: "One email, when your month is reached.",
    picture: "date",
    preview: "Confirm and we'll email you once, when your month is reached.",
  },
  posted: {
    title: "Confirm your processing time alert",
    line: "An email when USCIS posts a new time.",
    picture: "wait",
    preview: "Confirm and we'll email you when USCIS posts a new processing time.",
  },
  policy: {
    title: "Confirm your policy alerts",
    line: "At most one email a day.",
    picture: "news",
    preview: "Confirm and we'll email you on days a policy change you follow is recorded.",
  },
};

export function FollowConfirm({ kind, asked, picks, promise, also = [], confirmUrl, title = KINDS[kind].title, preview = KINDS[kind].preview }: FollowConfirmProps) {
  const { line, picture } = KINDS[kind];
  return (
    <ConfirmEmail
      previewText={preview}
      footerText="This address was entered for an email alert on PERM Tracker. It isn’t confirmed yet."
      title={title}
      line={line}
      picture={picture}
      button="Confirm the alert"
      confirmUrl={confirmUrl}
    >
      <Picked sentence={asked} picks={picks} />
      <Para>{promise}</Para>
      {also.length > 0 ? <Para>{`The same click also confirms ${also.join(", ")}.`}</Para> : null}
    </ConfirmEmail>
  );
}

FollowConfirm.PreviewProps = {
  kind: "month",
  asked: "You asked PERM Tracker to email you when USCIS reaches I-765s filed online in October 2026.",
  picks: ["I-765s", "online", "October 2026"],
  promise: "We'll send one email, when at least half that month's online cases are decided.",
  confirmUrl: "https://permtracker.app/month-alert/confirm?token=preview",
} satisfies FollowConfirmProps;

export default FollowConfirm;
