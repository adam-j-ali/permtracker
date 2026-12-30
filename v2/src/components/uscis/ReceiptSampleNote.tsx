import { IntentLink } from "@/components/ui/intent-link";

import { FoldCaret } from "@/components/data/Fold";
import { AroundMap } from "@/components/uscis/AroundMap";
import { SampleCaseTable } from "@/components/uscis/SampleCaseTable";
import { packAround } from "@/lib/aroundMap";
import { AROUND_SPAN } from "@/lib/aroundSpan";
import { blockPlace, getCasesAround, getMovesAround } from "@/lib/db/uscisSample";
import { CASE_STATUS_FILL } from "@/lib/statusTone";
import { softFail } from "@/lib/softRead";
import { addDaysToISO } from "@convex/lib/dateValidation";
import { BLOCK_NUMBERS_PER, RECEIPT_LAST_STATUS_SHOWN, SAMPLE_GROUP_TINT, blockFromInput, decidedOn, numberOrderNote, numbersFollowDates } from "@/lib/uscisSample";
import { CARD_TITLE } from "@/lib/pageTitle";

const NO_PLACE = { place: 0, checked: 0, open: 0 };

/** The nearest checked numbers listed on each side; the rest are counted, and the block's list has every one. */
const NEAREST = 10;
/** On a phone, the nearest three each side as cards (a short list; the block's list has every one). */
const PHONE_NEAREST = 3;

/**
 * Below a typed receipt's status card on /uscis-case-status: the numbers the sample checked within 500 either side, each
 * drawn and counted for any distance and form (AroundMap), the nearest ten on each side listed; and the link to how its block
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
  // A week of moves, to the last day any of these numbers was checked.
  const to = around.reduce((day, r) => (r.checked_on > day ? r.checked_on : day), "");
  const from = to && addDaysToISO(to, -6);
  const moves = around.length > 0 ? await getMovesAround(receipt, AROUND_SPAN, from).catch(softFail("getMovesAround", [])) : [];
  const listPage = Math.floor(place.place / BLOCK_NUMBERS_PER[0]) + 1;
  // An I-485J's lower numbers all read as waiting because USCIS's page never moves them: no count of them is a line.
  const ahead = form && !decidedOn(form) && place.checked > 0 && numbersFollowDates(receipt) ? place : null;
  const orderNote = numberOrderNote(receipt);
  // The list marks the reader's row from the page's memory (RememberReceipt), so the address never carries the number.
  const listHref = block
    ? `/uscis-receipt-blocks/${block}/numbers${listPage > 1 ? `?page=${listPage}` : ""}`
    : null;
  return (
    <section className="mt-8 border-2 border-border bg-card p-5 sm:p-6" aria-labelledby="sample-note-title">
      <h2 id="sample-note-title" className={CARD_TITLE}>
        The numbers around yours
      </h2>{" "}
      {orderNote ? <p className="mt-3 text-base leading-relaxed">{orderNote}</p> : null}{" "}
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
          <AroundMap key={receipt} receipt={receipt} pack={packAround(receipt, around, moves, { from, to })} ownForm={form} />{" "}
          {/* Open from the start: readers walked the map's numbers one press at a time to see what this list shows at once. */}
          <details open className="group/fold mt-3 border-t border-border">
            <summary className="flex min-h-11 cursor-pointer items-center justify-between gap-3 py-2">
              <h3 className="font-heading text-lg font-bold">The numbers nearest yours, in a list</h3> <FoldCaret />
            </summary>{" "}
            <SampleCaseTable
              rows={[...before, ...after]}
              phoneRows={[...before.slice(-PHONE_NEAREST), ...after.slice(0, PHONE_NEAREST)]}
              label={`The checked numbers nearest ${receipt}`}
            />
          </details>
        </div>
      ) : null}{" "}
      {block ? (
        <p className="mt-4 text-base leading-relaxed">
          This number sits in block <span className="font-mono font-bold">{block}</span>.{" "}
          <IntentLink href={`/uscis-receipt-blocks/${block}`} className="link">
            See how cases in block {block} are moving
          </IntentLink>
          {listHref && around.length > 0 ? (
            <>
              {" "}
              or{" "}
              <IntentLink href={listHref} className="link">
                each number checked in it
              </IntentLink>
            </>
          ) : null}
          .
        </p>
      ) : null}{" "}
      <p className="mt-1 text-base leading-relaxed">
        <IntentLink href="/guides/which-uscis-office-has-your-case#what-the-letters-on-your-receipt-number-say" className="link inline-flex min-h-11 items-center">
          What the three letters on your receipt number say
        </IntentLink>
      </p>
    </section>
  );
}
