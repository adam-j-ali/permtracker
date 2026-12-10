"use client";

import { useConvex, useMutation } from "convex/react";

import { api } from "@convex/_generated/api";
import type { Id } from "@convex/_generated/dataModel";
import { longDate } from "@convex/lib/months";
import { carriesToMyCases, dolCarriedFields, type DolCarried } from "@/lib/dolCarried";
import { tidyCaseNumber } from "@/lib/tidyCaseNumber";

/**
 * A PERM case or wage request number put on someone's own road fills its step from DOL's public record
 * (/api/my-road/record): the filing day, the decision and its day, the employer and the job title. Only fields still
 * empty are written, through the case's own update, so its date rules, step and receipt checks run as for any save.
 * Returns the sentence to show, or null when there was nothing to fill or the record couldn't be read.
 */
export function useFillFromDol(): (caseId: Id<"cases">, typed: string) => Promise<string | null> {
  const convex = useConvex();
  const update = useMutation(api.cases.update);
  return async (caseId, typed) => {
    const number = tidyCaseNumber(typed).toUpperCase();
    if (!carriesToMyCases(number)) return null;
    let got: { record: DolCarried; fromDol: boolean };
    try {
      const r = await fetch(`/api/my-road/record?case=${encodeURIComponent(number)}`);
      if (!r.ok) return null;
      got = (await r.json()) as { record: DolCarried; fromDol: boolean };
    } catch {
      return null;
    }
    const c = (await convex.query(api.cases.get, { id: caseId })) as Record<string, unknown> | null;
    if (!c) return null;
    const fill: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(dolCarriedFields(got.record))) {
      if (k === "caseNumber" || k === "pwdCaseNumber" || k === "eta9089CaseNumber") continue;
      const held = c[k];
      if (held === undefined || held === null || held === "") fill[k] = v;
    }
    if (Object.keys(fill).length === 0) return null;
    try {
      await update({ id: caseId, ...fill } as Parameters<typeof update>[0]);
    } catch {
      return null;
    }
    const filed = got.record.filed ? longDate(got.record.filed) : null;
    if (!got.fromDol) return filed ? `DOL hasn't listed it yet, so its filing day comes from the number: ${filed}.` : null;
    const decided = got.record.decided ? longDate(got.record.decided) : null;
    const status = got.record.outcome ? got.record.outcome.toLowerCase() : null;
    return [
      "Filled in from DOL's record:",
      filed ? `filed ${filed}` : null,
      decided && status ? `${status} ${decided}` : status ? `now ${status}` : null,
    ]
      .filter(Boolean)
      .join(" ")
      .replace(/: filed/, ": filed")
      .replace(/(\d{4}) (now|certified|denied|withdrawn|determination)/i, "$1, $2")
      .concat(".");
  };
}
