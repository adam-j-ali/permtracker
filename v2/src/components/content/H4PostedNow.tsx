import { KeepWhole } from "@/components/ui/keep-whole";
import { getUscisPosted } from "@/lib/db/uscisPosted";
import { formatAsOf } from "@/lib/dolFormat";
import { h4StayRows } from "@/lib/h4";
import { softFail } from "@/lib/softRead";
import { easternDay } from "@convex/lib/time";

/**
 * The H-4 extension's posted time, inside the guide that asks how long it takes: the H-4 page's own rows, with the day
 * USCIS posted them, so no month count is typed into the article.
 */
export async function H4PostedNow() {
  const doc = await getUscisPosted().catch(softFail("H4PostedNow.getUscisPosted", null));
  const rows = h4StayRows(doc, easternDay());
  const alone = rows.find((r) => r.key === "139B-H");
  const withPermit = rows.find((r) => r.key === "139BC-H");
  if (!doc || !alone) return <p>USCIS has no current posted time for an <KeepWhole>H-4</KeepWhole> extension.</p>;
  const posted = formatAsOf(doc.published) ?? doc.published;
  return (
    <p>
      <strong>
        <KeepWhole>{`${alone.text} for an H-4 extension on its own${withPermit ? `, and ${withPermit.text} for one filed with a work permit` : ""}.`}</KeepWhole>
      </strong>{" "}
      <KeepWhole>{`That's USCIS's ${posted} posting: it decided 8 in 10 within that time.`}</KeepWhole>
    </p>
  );
}
