/**
 * The one email to accounts made before Dec 26 2026: what's new since they joined (convex/whatsNewEmail.ts). The words
 * are convex/lib/whatsNew.ts. Product mail: its way out is one click with no sign-in, in the footer and the header.
 */
import type { Side } from "../../convex/lib/audience";
import { SITE_URL } from "../../convex/lib/links";
import { WHATS_NEW, WHATS_NEW_MORE, WHATS_NEW_QUESTION, WHATS_NEW_START, WHATS_NEW_SUBJECT } from "../../convex/lib/whatsNew";
import { EmailLayout, ItemList, MainButton, Para, PartTitle, Screen, SignOff } from "./components";

export interface WhatsNewProps {
  side: Side;
  name: string;
  /** Whether they have a case of their own: the email starts from it, or helps them add one. */
  started: boolean;
  /** The page that turns product updates off, signed for this address. */
  stopUrl: string;
  baseUrl?: string;
}

/** Each picture's width over its height. The .jpg files of the same names stay: emails already sent point at them. */
const SCREEN_SHAPE = { road: 880 / 515, deadlines: 880 / 627 } as const;

export function WhatsNew({ side, name, started, stopUrl, baseUrl = SITE_URL }: WhatsNewProps) {
  const start = WHATS_NEW_START[side][started ? "started" : "new"];
  const items = WHATS_NEW[side];
  const href = `${baseUrl}${start.path}`;
  return (
    <EmailLayout
      previewText={`${[start.title, ...items.map((i) => i.name)].join(". ")}.`}
      settingsUrl={stopUrl}
      settingsLabel="Stop product updates"
      footerText="You get this because you have a PERM Tracker account with product updates on. We send it once."
      hero={{ title: WHATS_NEW_SUBJECT, tint: "blue", picture: "news" }}
    >
      <Para>{`Hi ${name},`}</Para>
      <PartTitle>{start.title}</PartTitle>
      <Para>{start.words}</Para>
      <Screen src={`${SITE_URL}/images/email/whats-new-${start.screen}.png`} shape={SCREEN_SHAPE[start.screen]} alt={start.alt} href={href} />
      <MainButton href={href}>{start.button}</MainButton>
      <PartTitle>{WHATS_NEW_MORE}</PartTitle>
      <ItemList items={items.map((i) => ({ picture: `${SITE_URL}/images/email/${i.drawing}.png`, title: i.name, body: i.words, href: `${baseUrl}${i.path}` }))} />
      <Para>{WHATS_NEW_QUESTION[side]}</Para>
      <SignOff>
        Best regards,
        <br />
        The PERM Tracker team
      </SignOff>
    </EmailLayout>
  );
}

/** Preview props for the React Email dev server: the waiting side. */
WhatsNew.PreviewProps = {
  side: "waiting",
  name: "Jordan",
  started: true,
  stopUrl: "https://permtracker.app/prefs/unsubscribe?token=preview&kind=news",
} satisfies WhatsNewProps;

export default WhatsNew;
