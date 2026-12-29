/**
 * The one email to accounts made before Dec 26 2026: what's new since they joined (convex/whatsNewEmail.ts). The words
 * are convex/lib/whatsNew.ts. Product mail: its way out is one click with no sign-in, in the footer and the header.
 */
import type { Side } from "../../convex/lib/audience";
import { SITE_URL } from "../../convex/lib/links";
import { WHATS_NEW_LEAD, WHATS_NEW_QUESTION, WHATS_NEW_SUBJECT, whatsNewItems, type WhatsNewLook } from "../../convex/lib/whatsNew";
import { HERO_FILL } from "./components/EmailHero";
import { EmailLayout, FeatureCards, NextStep, Para, SignOff } from "./components";

export interface WhatsNewProps {
  side: Side;
  name: string;
  /** Whether they have a case of their own: the first card opens it, or helps them add one. */
  started: boolean;
  /** The page that turns product updates off, signed for this address. */
  stopUrl: string;
  baseUrl?: string;
}

export function WhatsNew({ side, name, started, stopUrl, baseUrl = SITE_URL }: WhatsNewProps) {
  const items = whatsNewItems(side, started);
  return (
    <EmailLayout
      previewText={`${items.map((i) => i.name).join(". ")}.`}
      settingsUrl={stopUrl}
      settingsLabel="Stop product updates"
      footerText="You get this because you have a PERM Tracker account with product updates on. We send it once."
      hero={{ title: WHATS_NEW_SUBJECT, tint: "blue", picture: "news" }}
    >
      <Para>{`Hi ${name},`}</Para>
      <Para>{WHATS_NEW_LEAD}</Para>
      <FeatureCards
        cards={items.map((i) => ({
          look: lookOf(i.look),
          title: i.name,
          body: i.words,
          href: `${baseUrl}${i.path}`,
          button: i.button,
        }))}
      />
      <NextStep {...splitQuestion(WHATS_NEW_QUESTION[side])} />
      <SignOff>
        Best regards,
        <br />
        The PERM Tracker team
      </SignOff>
    </EmailLayout>
  );
}

const lookOf = (look: WhatsNewLook) =>
  "screen" in look
    ? { src: `${SITE_URL}/images/email/whats-new-${look.screen}.jpg`, alt: look.alt }
    : { drawing: `${SITE_URL}/images/email/${look.drawing}.png`, side: look.side, ground: HERO_FILL[look.ground] };

/** The closing question, then how to answer it: "What would help you most right now? Reply and tell us. ..." */
function splitQuestion(question: string): { title: string; body: string } {
  const at = question.indexOf("? ") + 1;
  return { title: question.slice(0, at), body: question.slice(at).trim() };
}

/** Preview props for the React Email dev server: the waiting side. */
WhatsNew.PreviewProps = {
  side: "waiting",
  name: "Jordan",
  started: true,
  stopUrl: "https://permtracker.app/prefs/unsubscribe?token=preview&kind=news",
} satisfies WhatsNewProps;

export default WhatsNew;
