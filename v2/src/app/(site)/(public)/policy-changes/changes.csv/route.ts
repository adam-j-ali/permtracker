import { typeLabel } from "@/components/policy/docText";
import { listPolicyNotices } from "@/lib/db/policyNotices";
import { toCsv } from "@/lib/lists/csv";
import { csvFilename, CSV_ROW_CAP } from "@/lib/lists/serverList";
import { downloadHeaders } from "@/lib/openData";

/**
 * The policy page's Download CSV: its documents, newest first, at most CSV_ROW_CAP rows as every list's file holds.
 * The page's own window, expired with it by /api/revalidate-policy.
 */
export const revalidate = 21600;

export async function GET(): Promise<Response> {
  const all = [...(await listPolicyNotices())].sort((a, b) => b.publicationDate.localeCompare(a.publicationDate));
  const csv = toCsv(
    {
      filename: "policy-changes.csv",
      header: ["Date", "Kind", "Title", "Agencies", "Citation", "Link"],
      row: (n) => [n.publicationDate, typeLabel(n.type), n.title, n.agencies.join("; "), n.citation, n.url],
    },
    all.slice(0, CSV_ROW_CAP),
  );
  return new Response(csv, {
    headers: { ...downloadHeaders("csv", csvFilename("policy-changes.csv", all.length)), "X-Robots-Tag": "noindex" },
  });
}
