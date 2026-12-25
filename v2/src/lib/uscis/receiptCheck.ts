import "server-only";

import { owedChange } from "@convex/lib/receiptDates";
import { USCIS_GROUPS, parseResults, type UscisGroup, type UscisResult } from "@convex/lib/uscisWatch";

import { groupOf } from "@/lib/uscisNext";

import { fetchCaseStatus, type CaseStatusResult, type ClientDeps } from "./torchClient";

/**
 * One run of the receipt-alert check against USCIS's sandbox, by hand, telling nobody.
 *
 * It does what a scheduled run does with each watched receipt, up to the point where something would be written or
 * sent: ask USCIS, turn the answer into the results the alerts take (read by the alerts' own reader, parseResults), and
 * decide with the alerts' own rule (owedChange) whether the person would hear of it. It then returns what it decided.
 * It holds no address, reads no watch, and has no way to post a result or send a message.
 */
export interface CheckItem {
  receipt: string;
  /** The status the person was last told, or null when this would be the first one found. */
  told: string | null;
}

export type Decision =
  | "baseline" // the first status found: kept, and nobody is told
  | "unchanged" // the status they already know
  | "alert" // a new status: a scheduled run would queue an alert
  | "no-case" // USCIS has no case under the number: nobody is told
  | "retry"; // USCIS gave no answer to use: the next run asks again

export interface CheckLine {
  receipt: string;
  /** What USCIS's answer was: "ok", or why there was none. */
  answer: CaseStatusResult["kind"];
  /** The result as the alerts take it, or null when there's nothing to post. */
  result: UscisResult | null;
  told: string | null;
  decision: Decision;
}

/** USCIS's title as one of the alerts' groups. A title the site's list doesn't hold is "other", as it is there. */
export function alertGroup(title: string): UscisGroup {
  const key = groupOf(title);
  return (USCIS_GROUPS as readonly string[]).includes(key ?? "") ? (key as UscisGroup) : "other";
}

export async function checkReceipts(items: readonly CheckItem[], deps: ClientDeps = {}): Promise<CheckLine[]> {
  const lines: CheckLine[] = [];
  for (const { receipt, told } of items) {
    // One at a time: the client spaces the calls to USCIS's limit.
    const answer = await fetchCaseStatus(receipt, { ...deps, env: "sandbox", source: "check" });
    const now = deps.now ? deps.now() : new Date();
    const base = { receipt, answer: answer.kind, told };
    if (answer.kind !== "ok" && answer.kind !== "not_found") {
      lines.push({ ...base, result: null, decision: "retry" });
      continue;
    }
    const found = answer.kind === "ok" ? answer.status : null;
    const day = found?.modifiedAt?.slice(0, 10);
    const read = parseResults(
      {
        results: [
          {
            receipt,
            status: found?.statusText ?? "",
            group: found ? alertGroup(found.statusText) : "none",
            form: found?.formType ?? null,
            checkedAt: now.toISOString(),
            ...(day ? { uscisOn: day } : {}),
          },
        ],
      },
      now.getTime(),
    );
    if (!read.ok) throw new Error(`The alerts would refuse this result: ${read.message}`);
    const result = read.results[0]!;
    lines.push({ ...base, result, decision: decide(told, result) });
  }
  return lines;
}

function decide(told: string | null, r: UscisResult): Decision {
  if (r.group === "none") return "no-case";
  if (told === null) return "baseline";
  return owedChange({ lastAlertedStatus: told }, { status: r.status, uscisOn: r.uscisOn }) === null ? "unchanged" : "alert";
}
