/**
 * A short group of onward links, one line each, under one hairline. The link's text is its description, so it still
 * means something read out of context, and each is a 44px tap target.
 */
import { Section } from "react-email";

import { LineLink } from "./EmailParts";

export interface EmailLinkListItem {
  /** Absolute https://permtracker.app URL. Never a shortener or a redirect. */
  href: string;
  /** Self-describing link text. Not "click here", not a bare page name. */
  text: string;
}

export function EmailLinkList({ items }: { items: readonly EmailLinkListItem[] }) {
  if (items.length === 0) return null;
  return (
    <Section className="em-divider" style={{ borderTop: "1px solid #D9D9D9", paddingTop: "8px", marginTop: "20px" }}>
      {items.map((item) => (
        <LineLink key={item.href} href={item.href}>
          {item.text}
        </LineLink>
      ))}
    </Section>
  );
}
