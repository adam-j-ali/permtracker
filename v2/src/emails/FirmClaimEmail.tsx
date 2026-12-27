/**
 * The emails a law firm gets when it claims its page: the link that proves the claimant reads mail at the address, a
 * claim approved by hand, changes put up, changes not put up (with why), and a fresh link to edit the profile. The
 * words are convex/lib/firmClaimWords.ts.
 *
 * Every link here GRANTS something, so every one expires (convex/lib/expiringToken.ts), and each email says when. The
 * firm's name comes from our records, never from the form, so a stranger can't put words of their choosing in this
 * email. Like the alert confirmations it carries no opt-out: there's no subscription.
 */
import { EmailLayout, MainButton, Para, Small, type HeroTint } from "./components";
import { firmClaimWords, type FirmClaimEmailKind, type FirmClaimFacts } from "../../convex/lib/firmClaimWords";

export interface FirmClaimEmailProps extends FirmClaimFacts {
  /** Absolute link: the confirm page or the edit page. */
  url: string;
  /** How long the link works, in words: "7 days", "2 days". */
  validFor: string;
}

const TINT: Record<FirmClaimEmailKind, HeroTint> = { confirm: "blue", approved: "good", published: "good", declined: "aside", edit: "blue" };

export function FirmClaimEmail({ url, validFor, ...facts }: FirmClaimEmailProps) {
  const words = firmClaimWords(facts);
  return (
    <EmailLayout
      previewText={words.preview}
      hideSettingsLink
      footerText={`This address was entered to claim the page for ${facts.firmName} on PERM Tracker.`}
      hero={{ title: words.title, line: facts.firmName, tint: TINT[facts.kind] }}
    >
      <Para>{words.body}</Para>
      <MainButton href={url}>{words.button}</MainButton>
      <Small>{`The link works for ${validFor}. If you didn’t ask for this, ignore it: nothing changes.`}</Small>
    </EmailLayout>
  );
}
