import Link from "next/link";

import { getBlockFiguresFor, getBlockMix } from "@/lib/db/uscisSample";
import { formatAsOf } from "@/lib/dolFormat";
import { meetsFloor } from "@/lib/floors";
import { formatInt } from "@/lib/format";
import { softFail } from "@/lib/softRead";
import { blockCoverage, blockFormChoices, blockFromInput, numbersFollowDates, receivedSpan } from "@/lib/uscisSample";

/**
 * Under a receipt the sample hasn't read yet: the one true thing already known about its number, what the sample has
 * found in its block. Counts only, the block page's own, so no share and no margin. A block with fewer cases than the
 * share floor says nothing, and so does a failed read.
 */
export async function QueuedBlockLine({ receipt }: { receipt: string }) {
  const block = blockFromInput(receipt);
  if (!block) return null;
  const [rows, figures] = await Promise.all([
    getBlockMix(block).catch(softFail("QueuedBlockLine.mix", null)),
    getBlockFiguresFor([block]).catch(softFail("QueuedBlockLine.figures", null)),
  ]);
  const mix = rows ? blockFormChoices(rows.byForm)[0]!.mix : null;
  if (!rows || !mix || !meetsFloor("share", mix.total)) return null;
  const count = (key: string) => mix.groups.find((g) => g.key === key)?.n ?? 0;
  const received = numbersFollowDates(block) ? blockCoverage(figures?.[block], block).received : undefined;
  return (
    <p className="mt-3 max-w-2xl border-l-4 border-foreground pl-3 text-base leading-relaxed">
      {`Block ${block}${received ? `, received about ${receivedSpan(received)}` : ""}: our sample has checked ${formatInt(mix.total)} cases there, ${formatInt(count("approved"))} approved and ${formatInt(count("waiting") + count("rfe"))} still open, as of ${formatAsOf(rows.as_of) ?? rows.as_of}.`}{" "}
      <Link href={`/uscis-receipt-blocks/${block}`} className="link inline-flex min-h-11 items-center font-semibold">
        See the block
      </Link>
    </p>
  );
}
