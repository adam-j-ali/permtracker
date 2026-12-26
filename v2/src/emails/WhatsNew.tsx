/**
 * The one email to accounts made before Dec 26 2026: what's new since they joined (convex/whatsNewEmail.ts). The words
 * are convex/lib/whatsNew.ts. Product mail: its way out is one click with no sign-in, in the footer and the header.
 */
import type { Side } from "../../convex/lib/audience";
import { SITE_URL } from "../../convex/lib/links";
import { WHATS_NEW, WHATS_NEW_LEAD, WHATS_NEW_SUBJECT } from "../../convex/lib/whatsNew";
import { EmailLayout, ItemList, NextStep, Para, SignOff } from "./components";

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
      hero={{ title: WHATS_NEW_SUBJECT, tint: "blue", picture: "news" }}
    >
      <Para>{`Hi ${name},`}</Para>
      <Para>{WHATS_NEW_LEAD}</Para>
      {/* The plain-text copy runs each item into its address; here the item's name is the link, so it ends as a sentence. */}
      <ItemList
        items={items.map((i) => ({
          title: i.name.replace(/\.$/, ""),
          href: `${baseUrl}${i.path}`,
          body: i.words.replace(/:$/, "."),
        }))}
      />
      <NextStep {...splitQuestion(question)} />
      <SignOff>
        Best regards,
        <br />
        The PERM Tracker team
      </SignOff>
    </EmailLayout>
  );
}

/** The closing question, then how to answer it: "What would help you most right now? Reply and tell us. ..." */
function splitQuestion(question: string): { title: string; body: string } {
  const at = question.indexOf("? ") + 1;
  return { title: question.slice(0, at), body: question.slice(at).trim() };
}

/** Preview props for the React Email dev server: the waiting side. */
WhatsNew.PreviewProps = {
  side: "waiting",
  name: "Jordan",
  stopUrl: "https://permtracker.app/prefs/unsubscribe?token=preview&kind=news",
} satisfies WhatsNewProps;

export default WhatsNew;
