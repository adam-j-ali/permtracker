import type { CommentCount } from "@/lib/db/policyComments";
import type { PolicyNotice } from "@/lib/db/policyNotices";
import type { FeedDoc } from "@/lib/policyFeed";

import { DocRowView } from "./DocRowView";

/**
 * A document's row (DocRowView). The view is a client component, so a row travels in the page's data as its few fields
 * rather than as every element and class of the drawn row: with hundreds of rows, that's hundreds of kilobytes. The
 * fields a row never prints are left out before they travel.
 */
export function DocRow({
  doc,
  ...rest
}: {
  doc: FeedDoc | PolicyNotice;
  today: string;
  /** regulations.gov's count, while the comment period is open. */
  comments?: CommentCount | null;
  /** Our own article on this document (docExplainers), linked first. */
  explainer?: string;
  /** Who it touches, in the search's own group names; shown on the newest cards. */
  touches?: string[];
}) {
  const printed: Partial<FeedDoc> = { ...(doc as FeedDoc) };
  delete printed.topics;
  delete printed.source;
  delete printed.correctionOf;
  // An empty field isn't sent: the view reads each one only when it holds something.
  for (const key of Object.keys(printed) as (keyof FeedDoc)[]) if (printed[key] === null) delete printed[key];
  return (
    <DocRowView
      doc={
        {
          ...printed,
          ...(printed.corrections ? { corrections: printed.corrections.map(({ documentNumber, url, publicationDate }) => ({ documentNumber, url, publicationDate })) } : null),
        } as FeedDoc
      }
      {...rest}
    />
  );
}
