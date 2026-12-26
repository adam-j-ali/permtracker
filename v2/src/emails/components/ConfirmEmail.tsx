/**
 * The email behind every "email me when" box, before anything is on: what the click turns on, one button, and what
 * happens if they never asked. One shape for all of them.
 *
 * The click is consent only for what the email said, so everything it confirms stands ABOVE the button: the thing
 * followed, how often we'll write, and any second opt-in ticked with it. And one job: no link but the button's.
 */
import type * as React from "react";

import { EmailLayout } from "./EmailLayout";
import type { EmailPicture } from "./EmailHero";
import { MainButton, Para, Small } from "./EmailParts";

export interface ConfirmEmailProps {
  previewText: string;
  footerText: string;
  title: string;
  /** What will come, in a few words. */
  line?: string;
  picture: EmailPicture;
  /** What's followed and what we promise, above the button. */
  children: React.ReactNode;
  /** The product-news box was ticked too. */
  includesNews?: boolean;
  /** The weekly digest's box was ticked too. */
  includesNewsletter?: boolean;
  button: string;
  confirmUrl: string;
  /** What reads better under the button: a list too long to sit above it. */
  after?: React.ReactNode;
}

export function ConfirmEmail({
  previewText,
  footerText,
  title,
  line,
  picture,
  children,
  includesNews = false,
  includesNewsletter = false,
  button,
  confirmUrl,
  after,
}: ConfirmEmailProps) {
  return (
    <EmailLayout previewText={previewText} hideSettingsLink footerText={footerText} hero={{ title, line, tint: "blue", picture }}>
      {children}
      {includesNews ? <Para>You also asked for occasional product news. The same click confirms that.</Para> : null}
      {includesNewsletter ? <Para>You also asked for the weekly digest. The same click confirms that.</Para> : null}
      <MainButton href={confirmUrl}>{button}</MainButton>
      {after}
      <Small>If you didn’t ask for this, ignore it. One reminder comes tomorrow, and nothing after that.</Small>
    </EmailLayout>
  );
}
