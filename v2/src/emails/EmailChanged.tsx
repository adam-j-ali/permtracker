/**
 * The notice to an account's old address when its email changes (convex/emailMove.ts). The new address is masked, since
 * this inbox may be someone else's now, and the button opens a page that puts the change back.
 */
import { EmailLayout, MainButton, Para, Small } from "./components";

export interface EmailChangedProps {
  /** "Saturday, December 26, 2026 at 2:10 PM EST" */
  when: string;
  /** Masked: "j•••@example.com" */
  newEmail: string;
  /** Google sign-in with this address still opens the account. */
  google: boolean;
  /** The page that puts it back, until "Saturday, January 2, 2027". None when the account only went back to an address. */
  undo?: { url: string; until: string };
}

/** The words, once, for the page and the plain text. */
export function emailChangedLines(p: EmailChangedProps) {
  return {
    what: `On ${p.when}, the email on your PERM Tracker account changed from this address to ${p.newEmail}. If you did this, there's nothing to do.`,
    google: p.google
      ? "Google sign-in with your old address still works. You can stop it in Settings once your account has a password."
      : null,
    undo: p.undo
      ? {
          url: p.undo.url,
          button: "This wasn't me, change it back",
          about: `The button works until ${p.undo.until}. It puts this address back, signs out every device and removes the password, so only this inbox can set a new one.`,
        }
      : null,
  };
}

export function EmailChanged(props: EmailChangedProps) {
  const lines = emailChangedLines(props);
  return (
    <EmailLayout
      previewText={`It's now ${props.newEmail}.${props.undo ? " If that wasn't you, you can change it back." : ""}`}
      hero={{ title: "Your account's email was changed" }}
      footerText="You're receiving this email because this address was the email on a PERM Tracker account."
      hideSettingsLink
    >
      <Para>{lines.what}</Para>
      {lines.google ? <Para>{lines.google}</Para> : null}
      {lines.undo ? (
        <>
          <MainButton href={lines.undo.url}>{lines.undo.button}</MainButton>
          <Small>{lines.undo.about}</Small>
        </>
      ) : null}
    </EmailLayout>
  );
}

EmailChanged.PreviewProps = {
  when: "Saturday, December 26, 2026 at 2:10 PM EST",
  newEmail: "j•••@example.com",
  google: true,
  undo: { url: "https://permtracker.app/prefs/email-undo?m=preview&token=preview", until: "Saturday, January 2, 2027" },
} satisfies EmailChangedProps;

export default EmailChanged;
