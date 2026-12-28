/**
 * Where an address's mail is read, for the services whose web address its domain gives away. A company's own domain
 * says nothing about who runs its mail, so it answers null.
 */
export interface Mailbox {
  /** The service, as the button names it. */
  name: string;
  href: string;
  /** Google signs its own addresses in without a code. */
  google?: true;
  /** The link searches every folder, Spam included. */
  findsSpam?: true;
}

// Our mail of the last day, wherever Gmail filed it: `in:anywhere` reads Spam and the Updates tab too.
const GMAIL: Mailbox = {
  name: "Gmail",
  href: `https://mail.google.com/mail/u/0/#search/${encodeURIComponent("from:permtracker.app in:anywhere newer_than:1d")}`,
  google: true,
  findsSpam: true,
};
const OUTLOOK: Mailbox = { name: "Outlook", href: "https://outlook.live.com/mail/0/" };
const YAHOO: Mailbox = { name: "Yahoo Mail", href: "https://mail.yahoo.com/" };
const ICLOUD: Mailbox = { name: "iCloud Mail", href: "https://www.icloud.com/mail" };

const BY_DOMAIN: Readonly<Record<string, Mailbox>> = {
  "gmail.com": GMAIL,
  "googlemail.com": GMAIL,
  "outlook.com": OUTLOOK,
  "hotmail.com": OUTLOOK,
  "live.com": OUTLOOK,
  "msn.com": OUTLOOK,
  "yahoo.com": YAHOO,
  "ymail.com": YAHOO,
  "icloud.com": ICLOUD,
  "me.com": ICLOUD,
  "mac.com": ICLOUD,
};

export function mailboxOf(address: string): Mailbox | null {
  const domain = address.trim().toLowerCase().split("@").pop() ?? "";
  return Object.hasOwn(BY_DOMAIN, domain) ? BY_DOMAIN[domain]! : null;
}
