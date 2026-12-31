"use client";

import { CARD_TITLE } from "@/lib/pageTitle";
import { useEffect, useState } from "react";

import { useAccountUpdates } from "@/components/cases/useAccountUpdates";
import { IntentLink } from "@/components/ui/intent-link";
import { KeepWhole } from "@/components/ui/keep-whole";
import { casePathFor } from "@/lib/notificationPath";
import { savedForCase, type SavedReceiptUpdates } from "@/lib/uscis/accountUpdates";
import { deviceStore, keepSeen, lineKey, newLines, readSeen, UPDATES_SEEN_ON } from "@/lib/uscis/updatesSeen";
import { receiptsOfCase } from "@convex/lib/caseReceipts";
import { shortDate } from "@convex/lib/months";

interface Fresh {
  caseId: string;
  form: string;
  words: string;
}

type OwnCase = Record<string, unknown> & { _id: string };

/**
 * The account updates saved since the home was last shown on this device, said once. The browser keeps the days and codes
 * under the case and the step (updatesSeen.ts), so a first visit says nothing and only notes what's there.
 */
export function NewUpdates({ cases }: { cases: readonly OwnCase[] }) {
  const { receipts, loaded } = useAccountUpdates();
  if (!UPDATES_SEEN_ON || !loaded) return null;
  return <Said cases={cases} receipts={receipts} />;
}

function Said({ cases, receipts }: { cases: readonly OwnCase[]; receipts: readonly SavedReceiptUpdates[] }) {
  const [{ fresh, places }] = useState(() => {
    const out: Fresh[] = [];
    const places = cases
      .filter((c) => c.isSample !== true)
      .flatMap((c) => {
        const saved = savedForCase(c, receipts);
        return receiptsOfCase(c as Record<string, string | undefined>).map(({ field, form }) => {
          const lines = saved[field]?.lines ?? [];
          const place = `home:${c._id}:${field}`;
          const unseen = newLines(lines, readSeen(place, deviceStore()));
          // Newest first, so the first unseen line is the news.
          const line = unseen.size > 0 ? lines.find((l) => unseen.has(lineKey(l))) : undefined;
          if (line) out.push({ caseId: c._id, form, words: `${line.code ?? (line.silent ? "a silent update" : "an update")} on ${shortDate(line.on) ?? line.on}` });
          return { place, lines };
        });
      });
    return { fresh: out, places };
  });
  useEffect(() => {
    for (const { place, lines } of places) keepSeen(place, lines, deviceStore());
  }, [places]);
  if (fresh.length === 0) return null;
  return (
    <section aria-labelledby="new-updates-h" className="object p-4 sm:p-5">
      <h2 id="new-updates-h" className={CARD_TITLE}>
        New from your USCIS account
      </h2>{" "}
      <ul className="mt-2">
        {fresh.map((f) => (
          <li key={`${f.caseId}-${f.form}`}>
            <IntentLink href={casePathFor({ caseId: f.caseId, opensAt: "updates" })} className="link inline-flex min-h-11 items-center text-base font-semibold">
              <KeepWhole>{`${f.form}: ${f.words}`}</KeepWhole>
            </IntentLink>
          </li>
        ))}
      </ul>
    </section>
  );
}
