"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { IntentLink } from "@/components/ui/intent-link";

import { KeepWhole } from "@/components/ui/keep-whole";
import { sentenceCase } from "@/components/greenCard/sentenceCase";
import { formatAsOf } from "@/lib/dolFormat";
import type { GreenCardHomeData, HomeNumber } from "@/lib/greenCard/home";
import type { Seen } from "@/lib/greenCard/sinceLastLook";
import { changedSince } from "@/lib/greenCard/today";
import { forCase } from "@/lib/myCase/whose";
import { readerToday } from "@/lib/readerToday";
import { SECTION_TITLE } from "@/lib/pageTitle";

const KEY = "pt-home-today";

/** The statuses that moved since the person last looked, kept in this browser. Empty where it keeps nothing. */
function useChanged(numbers: readonly HomeNumber[]): HomeNumber[] {
  const [changed, setChanged] = useState<HomeNumber[]>([]);
  const signature = JSON.stringify(numbers.map((n) => [n.number, n.status]));
  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(KEY);
      const read = changedSince(numbers, (raw ? JSON.parse(raw) : {}) as Seen, readerToday());
      if (read.next) window.localStorage.setItem(KEY, JSON.stringify(read.next));
      setChanged(read.changed);
    } catch {
      // A browser that keeps nothing: the card shows only what's to do.
    }
    // `numbers` is read through its signature, so a new array with the same statuses doesn't re-run this.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [signature]);
  return changed;
}

/**
 * The top of the waiting person's home: what changed on their numbers since their last visit, and the one thing to do
 * now. Nothing changed and nothing to do draws no card at all.
 */
export function TodayCard({ numbers, doNow, whose }: Pick<GreenCardHomeData, "numbers" | "doNow" | "whose">) {
  const changed = useChanged(numbers);
  if (changed.length === 0 && !doNow) return null;
  return (
    <section aria-labelledby="today-title" className="object object-todo p-5 sm:p-6">
      <h2 id="today-title" className={SECTION_TITLE}>
        Today
      </h2>{" "}
      {changed.length > 0 ? (
        <>
          <h3 className="mt-3 text-sm font-semibold text-muted-foreground">Changed since your last visit</h3>{" "}
          <ul className="mt-1 space-y-1">
            {changed.map((n) => (
              <li key={n.key}>
                <IntentLink href={n.href} className="link inline-flex min-h-11 items-center text-base font-semibold">
                  <KeepWhole>{`${n.form}: ${sentenceCase(n.status!)}${n.since ? `, since ${formatAsOf(n.since) ?? n.since}` : ""}`}</KeepWhole>
                </IntentLink>{" "}
                {n.whose ? (
                  <span className="block text-sm text-muted-foreground" data-private={n.whose.named ? true : undefined}>
                    <KeepWhole>{forCase(n.whose)}</KeepWhole>
                  </span>
                ) : null}
              </li>
            ))}
          </ul>
        </>
      ) : null}{" "}
      {doNow ? (
        <>
          <h3 className="mt-3 text-sm font-semibold text-muted-foreground">To do now</h3>{" "}
          {whose ? (
            <p className="text-base text-muted-foreground" data-private={whose.named ? true : undefined}>
              <KeepWhole>{forCase(whose)}</KeepWhole>
            </p>
          ) : null}{" "}
          <p className="text-base font-semibold">
            <Link href={doNow.href} className="link inline-flex min-h-11 items-center">
              <KeepWhole>{doNow.label}</KeepWhole>
            </Link>
          </p>
        </>
      ) : null}
    </section>
  );
}
