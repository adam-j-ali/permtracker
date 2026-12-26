/**
 * The notice to an account's old address when its email changes (convex/emailMove.ts). The new address is masked, since
 * this inbox may be someone else's now, and the button opens a page that puts the change back.
 */
import { Section, Text } from "react-email";
import { EmailButton, EmailLayout } from "./components";
import { SANS_STACK } from "./components/QueueStamp";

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
      footerText="You're receiving this email because this address was the email on a PERM Tracker account."
      hideSettingsLink
    >
      <Text className="em-text" style={styles.title}>
        Your account&rsquo;s email was changed
      </Text>
      <Text className="em-text-body" style={styles.body}>
        {lines.what}
      </Text>
      {lines.google && (
        <Text className="em-text-body" style={styles.body}>
          {lines.google}
        </Text>
      )}
      {lines.undo && (
        <>
          <Section style={styles.cta}>
            <EmailButton href={lines.undo.url} variant="primary">
              {lines.undo.button}
            </EmailButton>
          </Section>
          <Text className="em-text-secondary" style={styles.note}>
            {lines.undo.about}
          </Text>
        </>
      )}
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

const styles = {
  title: { fontFamily: SANS_STACK, color: "#1A1A1A", fontSize: "24px", fontWeight: 700, lineHeight: "30px", margin: "0 0 16px 0" },
  body: { fontFamily: SANS_STACK, color: "#2A2A2A", fontSize: "16px", lineHeight: "26px", margin: "0 0 20px 0" },
  cta: { marginBottom: "20px" },
  note: { fontFamily: SANS_STACK, color: "#5A5A5A", fontSize: "14px", lineHeight: "20px", margin: "0 0 12px 0" },
} as const;
