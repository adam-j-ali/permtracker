import Link from "next/link";

import { SampleCaseTable } from "@/components/uscis/SampleCaseTable";
import { blockPlace, getCasesAround } from "@/lib/db/uscisSample";
import { CASE_STATUS_FILL } from "@/lib/statusTone";
import { softFail } from "@/lib/softRead";
import { BLOCK_NUMBERS_PER, RECEIPT_LAST_STATUS_SHOWN, SAMPLE_GROUP_TINT, SAMPLE_GROUP_WORD, blockFromInput, decidedOn, groupCounts } from "@/lib/uscisSample";

const NO_PLACE = { place: 0, checked: 0, open: 0 };

/** How far either side of a typed number the note reads: 500, so 1,000 numbers around it. */
export const AROUND_SPAN = 500;
/** The nearest checked numbers listed on each side; the rest are counted, and the block's list has every one. */
const NEAREST = 10;
/** On a phone, the nearest three each side as cards (a short list; the block's list has every one). */
const PHONE_NEAREST = 3;

/**
 * Below a typed receipt's status card on /uscis-case-status: the numbers the sample checked within 500 either side, as
 * a bar in the status colours and counted by status, the nearest ten on each side listed; and the link to how its block
 * is moving and to every number checked in that block (the Privacy Policy, "Our sample of USCIS cases"). The number's
 * own last status is the card above it (ReceiptStatusCard).
 */
export async function ReceiptSampleNote({ receipt, form }: { receipt: string; form?: string | null }) {
  const block = blockFromInput(receipt);
  const shown = RECEIPT_LAST_STATUS_SHOWN;
  const [around, place] = await Promise.all([
    shown ? getCasesAround(receipt, AROUND_SPAN).catch(softFail("getCasesAround", [])) : [],
    shown && block ? blockPlace(receipt, form).catch(softFail("blockPlace", NO_PLACE)) : NO_PLACE,
  ]);
  if (!block && around.length === 0) return null;
  const before = around.filter((r) => r.receipt < receipt).slice(-NEAREST);
  const after = around.filter((r) => r.receipt > receipt).slice(0, NEAREST);
  const counts = groupCounts(around);
  const listPage = Math.floor(place.place / BLOCK_NUMBERS_PER[0]) + 1;
  // An I-485J's lower numbers all read as waiting because USCIS's page never moves them: no count of them is a line.
  const ahead = form && !decidedOn(form) && place.checked > 0 ? place : null;
  const listHref = block
    ? `/uscis-receipt-blocks/${block}/numbers?${new URLSearchParams({ ...(listPage > 1 ? { page: String(listPage) } : {}), at: receipt })}`
    : null;
  return (
    <section className="mt-8 border-2 border-border bg-card p-5 sm:p-6" aria-labelledby="sample-note-title">
      <h2 id="sample-note-title" className="font-heading text-xl font-bold">
        The numbers around yours
      </h2>{" "}
      {ahead && block ? (
        // The question a waiting person asks first: how many cases of their kind, filed before theirs in the same
        // block, are still open. Counted over the numbers the sample checked, and said so.
        <div className="mt-4">
          <p className="font-mono text-3xl font-bold tabular-nums">
            <span className="font-sans text-lg font-semibold">At least</span> {ahead.open.toLocaleString("en-US")}{" "}
            <span className="font-sans text-lg font-semibold">still open ahead of yours</span>
          </p>{" "}
          <div aria-hidden="true" className="mt-2 flex h-3 w-full max-w-md overflow-hidden border-2 border-foreground bg-card">
            <span className={`h-full ${CASE_STATUS_FILL[SAMPLE_GROUP_TINT.waiting ?? "flat"]}`} style={{ width: `${(100 * ahead.open) / ahead.checked}%` }} />
            <span className={`h-full ${CASE_STATUS_FILL.flat}`} style={{ width: `${(100 * (ahead.checked - ahead.open)) / ahead.checked}%` }} />
          </div>{" "}
          <p className="mt-2 text-base leading-relaxed">
            {`Of the ${ahead.checked.toLocaleString("en-US")} lower ${form} numbers in block ${block} our sample checked, ${ahead.open.toLocaleString("en-US")} are still waiting or answering an evidence request, and ${(ahead.checked - ahead.open).toLocaleString("en-US")} are decided. Numbers we didn't check can be open too, and USCIS doesn't always decide in receipt order, so read it as a guide.`}
          </p>
        </div>
      ) : null}{" "}
      {around.length > 0 ? (
        <div className="mt-4">
          {/* The same counts as the sentence below, drawn: one stripe a status, as wide as its share. */}
          <div aria-hidden="true" className="flex h-8 w-full overflow-hidden border-2 border-foreground bg-card">
            {counts.map((c) => (
              <span
                key={c.grp}
                className={`h-full border-r-2 border-card last:border-r-0 ${CASE_STATUS_FILL[SAMPLE_GROUP_TINT[c.grp] ?? "flat"]}`}
                style={{ width: `${(100 * c.n) / around.length}%` }}
              />
            ))}
          </div>{" "}
          <p className="mt-2 text-base leading-relaxed">
            Of the 1,000 numbers around yours, 500 on each side, our sample checked {around.length.toLocaleString("en-US")}:{" "}
            {counts.map((c, i) => (
              <span key={c.grp}>
                <span className="whitespace-nowrap">
                  <span aria-hidden="true" className={`mr-1 inline-block size-3 border border-foreground align-middle ${CASE_STATUS_FILL[SAMPLE_GROUP_TINT[c.grp] ?? "flat"]}`} />
                  {c.n.toLocaleString("en-US")} {(SAMPLE_GROUP_WORD[c.grp] ?? c.grp).toLowerCase()}
                  {i < counts.length - 1 ? "," : ""}
                </span>
                {i < counts.length - 1 ? " " : ""}
              </span>
            ))}
            . The nearest are listed below.
          </p>{" "}
          <SampleCaseTable
            rows={[...before, ...after]}
            phoneRows={[...before.slice(-PHONE_NEAREST), ...after.slice(0, PHONE_NEAREST)]}
            label={`The checked numbers nearest ${receipt}`}
          />
        </div>
      ) : null}{" "}
      {block ? (
        <p className="mt-4 text-base leading-relaxed">
          This number sits in block <span className="font-mono font-bold">{block}</span>.{" "}
          <Link href={`/uscis-receipt-blocks/${block}`} className="link">
            See how cases in block {block} are moving
          </Link>
          {listHref && around.length > 0 ? (
            <>
              {" "}
              or{" "}
              <Link href={listHref} className="link">
                each number checked in it
              </Link>
            </>
          ) : null}
          .
        </p>
      ) : null}
    </section>
  );
}
