/**
 * Several alerts in one email: the day's bundle.
 *
 * Sent by `alertOutbox.sendBundles` when more than one thing an address follows moved since it was last written to.
 * Each is one row: what kind of thing it is, which one (the link to its page), and what happened. The per-kind emails
 * carry the long context; a bundle is the index into it.
 *
 * A row's edge takes the site's status colours: green for good news, red for bad, blue for a figure that moved. The
 * words beside it say which.
 */
import { EmailLayout, ItemList, Para, Small, STATUS_BLOCK } from "./components";
import type { AlertKind } from "../../convex/lib/alertKinds";

export interface DailyUpdateItem {
  kind: AlertKind;
  title: string;
  line: string;
  url: string;
  tone?: "good" | "bad" | "neutral";
}

export interface DailyUpdateProps {
  items: DailyUpdateItem[];
  /** The address's preference page (magic link, off only). */
  prefsUrl: string;
  /** One click turns every alert kind off. Pairs with List-Unsubscribe. */
  stopUrl: string;
  /** More items wait than one email carries; they come tomorrow. */
  moreWaiting?: boolean;
}

const KIND_LABEL: Record<DailyUpdateItem["kind"], string> = {
  case: "Case status",
  queue: "DOL queue",
  bulletin: "Visa bulletin",
  employer: "Employer you follow",
  match: "A PERM that may be yours",
  uscis: "USCIS receipt",
  block: "Receipt block you follow",
  month: "Filing month you follow",
  posted: "Posted time you follow",
  policy: "Policy changes you follow",
};

const EDGE = { good: STATUS_BLOCK.good.fill, bad: STATUS_BLOCK.bad.fill, neutral: "#2563EB" } as const;

export function DailyUpdate({ items, prefsUrl, stopUrl, moreWaiting = false }: DailyUpdateProps) {
  return (
    <EmailLayout
      previewText={items.map((i) => `${i.title}: ${i.line}`).join(", ").slice(0, 140)}
      hero={{ title: `${items.length} things you follow moved`, line: "Since we last wrote.", tint: "blue" }}
      settingsUrl={prefsUrl}
      settingsLabel="Email preferences"
      stopLink={{ href: stopUrl, label: "Stop all of these alerts" }}
      footerText="A change to a case comes at once. Other alerts from one day come together in one email like this, and each row links to the full picture."
    >
      <ItemList
        items={items.map((i) => ({ mark: EDGE[i.tone ?? "neutral"], over: KIND_LABEL[i.kind], title: i.title, href: i.url, body: i.line }))}
      />
      {moreWaiting ? <Para>More updates are waiting than one email carries. They come in tomorrow’s email.</Para> : null}
      <Small>None of this predicts your case.</Small>
    </EmailLayout>
  );
}

DailyUpdate.PreviewProps = {
  items: [
    { kind: "bulletin", title: "EB-2 India", line: "January 1, 2013 to February 1, 2013", url: "https://permtracker.app/visa-bulletin", tone: "good" },
    { kind: "employer", title: "Example Systems, Inc.", line: "DOL certified 42 of its cases", url: "https://permtracker.app/perm-employers/example-systems-inc", tone: "good" },
  ],
  prefsUrl: "https://permtracker.app/prefs?token=preview",
  stopUrl: "https://permtracker.app/prefs/unsubscribe?token=preview",
} satisfies DailyUpdateProps;

export default DailyUpdate;
