"use client";

import Link from "next/link";
import { IntentLink } from "@/components/ui/intent-link";

import { buttonVariants } from "@/components/ui/button";
import { choiceVariants } from "@/components/ui/choice";
import { useUrlSearchParams } from "@/hooks/useUrlSearchParams";
import { NATION, placeHref } from "@/lib/h1bRanks";
import { US_STATE_NAMES } from "@/lib/usStateNames";

/** Every place's own page, the one being read marked. Each link keeps the year and ranking set in the address. */
export function H1bStateLinks({ state, states }: { state: string; states: readonly string[] }) {
  const params = useUrlSearchParams();
  return (
    <ul className="mt-4 flex flex-wrap gap-2">
      {state !== NATION ? (
        <li>
          <Link href={placeHref(NATION, params)} className={buttonVariants({ variant: "outline", size: "default" })}>
            Whole country
          </Link>{" "}
        </li>
      ) : null}
      {[...states]
        .sort((a, b) => (US_STATE_NAMES[a] ?? a).localeCompare(US_STATE_NAMES[b] ?? b))
        .map((code) => (
          <li key={code}>
            {code === state ? (
              <span aria-current="page" className={choiceVariants({ on: true })}>
                {US_STATE_NAMES[code]}
              </span>
            ) : (
              <IntentLink href={placeHref(code, params)} className={choiceVariants()}>
                {US_STATE_NAMES[code]}
              </IntentLink>
            )}{" "}
          </li>
        ))}
    </ul>
  );
}
