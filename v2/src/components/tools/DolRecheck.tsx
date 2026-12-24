"use client";

import { useState } from "react";

import { Button } from "@/components/ui/button";
import { recheckWords, type RecheckAnswer } from "@/lib/dolRecheck";
import { dataFetch } from "@/lib/net/dataFetch";

/**
 * For a case at reconsideration or BALCA: what our last check found and its day, and a button that asks DOL again now.
 * The answer is read out where it lands, and the button stays for another try.
 */
export function DolRecheck({ caseNumber, status, checkedOn }: { caseNumber: string; status: string; checkedOn: string | null }) {
  const [asking, setAsking] = useState(false);
  const [answer, setAnswer] = useState<RecheckAnswer | null>(null);

  async function ask() {
    setAsking(true);
    try {
      const res = await dataFetch("/api/dol-recheck", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ case: caseNumber }),
        timeoutMs: 12_000,
      });
      const body = (await res.json()) as RecheckAnswer;
      setAnswer(typeof body?.ok === "boolean" ? body : { ok: false, reason: "unavailable" });
    } catch {
      setAnswer({ ok: false, reason: "unavailable" });
    } finally {
      setAsking(false);
    }
  }

  return (
    <div className="mt-6 flex flex-wrap items-center gap-x-4 gap-y-3">
      <p className="min-w-0 flex-1 basis-64 text-base" role="status">
        {answer
          ? recheckWords(answer)
          : checkedOn
            ? `Our last check found ${status} on ${checkedOn}. An appeal can be decided any day.`
            : "An appeal can be decided any day."}
      </p>{" "}
      <Button variant="outline" className="min-h-11" onClick={() => void ask()} loading={asking} loadingText="Asking DOL...">
        Check with DOL now
      </Button>
    </div>
  );
}
