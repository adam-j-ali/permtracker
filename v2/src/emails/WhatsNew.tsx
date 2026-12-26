/**
 * The one email to accounts made before Dec 26 2026: what's new since they joined (convex/whatsNewEmail.ts). The words
 * are convex/lib/whatsNew.ts. Product mail: its way out is one click with no sign-in, in the footer and the header.
 */
import { Link, Section, Text } from "react-email";

import type { Side } from "../../convex/lib/audience";
import { SITE_URL } from "../../convex/lib/links";
import { WHATS_NEW, WHATS_NEW_LEAD } from "../../convex/lib/whatsNew";
import { EmailLayout } from "./components";
import { EmailKeepWhole } from "./components/EmailKeepWhole";

export interface WhatsNewProps {
  side: Side;
  name: string;
  /** The page that turns product updates off, signed for this address. */
  stopUrl: string;
  baseUrl?: string;
}

export function WhatsNew({ side, name, stopUrl, baseUrl = SITE_URL }: WhatsNewProps) {
  const { items, question } = WHATS_NEW[side];
  return (
    <EmailLayout
      previewText={items.map((i) => i.name).join(" ")}
      settingsUrl={stopUrl}
      settingsLabel="Stop product updates"
      footerText="You get this because you have a PERM Tracker account with product updates on. We send it once."
    >
      <Text className="em-text" style={styles.greeting}>
        Hi {name},
      </Text>
      <Text className="em-text-body" style={styles.line}>
        {WHATS_NEW_LEAD}
      </Text>
      {items.map((i) => (
        <Section key={i.name} style={styles.item}>
          <Text className="em-text-body" style={styles.line}>
            <strong className="em-text" style={styles.name}>
              <EmailKeepWhole>{i.name}</EmailKeepWhole>
            </strong>{" "}
            <EmailKeepWhole>{i.words}</EmailKeepWhole>{" "}
            <Link href={`${baseUrl}${i.path}`} className="em-link" style={styles.link}>
              {`${baseUrl.replace(/^https?:\/\//, "")}${i.path}`}
            </Link>
          </Text>
        </Section>
      ))}
      <Text className="em-text" style={styles.question}>
        {question}
      </Text>
      <Text className="em-text-body" style={styles.line}>
        Best regards,
        <br />
        The PERM Tracker team
      </Text>
    </EmailLayout>
  );
}

const styles = {
  greeting: { color: "#18181b", fontSize: "20px", fontWeight: "700" as const, margin: "0 0 12px 0" },
  item: { marginBottom: "4px" },
  line: { color: "#3f3f46", fontSize: "16px", lineHeight: "26px", margin: "0 0 12px 0" },
  name: { color: "#18181b" },
  link: { color: "#18181b", fontWeight: "700" as const, textDecoration: "underline" },
  question: { color: "#18181b", fontSize: "16px", fontWeight: "700" as const, lineHeight: "26px", margin: "20px 0 16px 0" },
} as const;

/** Preview props for the React Email dev server: the waiting side. */
WhatsNew.PreviewProps = {
  side: "waiting",
  name: "Jordan",
  stopUrl: "https://permtracker.app/prefs/unsubscribe?token=preview&kind=news",
} satisfies WhatsNewProps;

export default WhatsNew;
