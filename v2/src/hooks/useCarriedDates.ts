"use client";

import { useMemo, useSyncExternalStore } from "react";

import {
  decodeCarried,
  decodeCarriedNumber,
  encodeCarried,
  encodeCarriedNumber,
  readCarried,
  readCarriedNumber,
  storedRecordQuery,
  subscribeCarried,
  type CarriedDates,
  carriedReceipt,
  type CarriedNumber,
} from "@/lib/carriedCase";
import { readDolCarry, type DolCarried } from "@/lib/dolCarried";
import { carriedPasted } from "@/lib/uscis/pastedCarry";

/** The encoded form is the snapshot: a string compares equal between reads, an object wouldn't. */
function snapshot(): string {
  const d = readCarried();
  return d ? encodeCarried(d) : "";
}

/**
 * The deadline calculator's dates this visitor brought into the app, or null
 * (src/lib/carriedCase.ts). Null on the server and in the first client render,
 * so a page hydrates the same either way and picks the dates up straight after.
 */
export function useCarriedDates(): { dates: CarriedDates | null; key: string } {
  const key = useSyncExternalStore(subscribeCarried, snapshot, () => "");
  const dates = useMemo(() => decodeCarried(key), [key]);
  return { dates, key };
}

function numberSnapshot(): string {
  const n = readCarriedNumber();
  return n ? encodeCarriedNumber(n) : "";
}

/**
 * The number a lookup's "Save it to my road" carried into the app, or null (src/lib/carriedCase.ts). Null on the
 * server and in the first client render, like the dates; `key` remounts a form once the number is read.
 */
export function useCarriedNumber(): { carried: CarriedNumber | null; key: string } {
  const key = useSyncExternalStore(subscribeCarried, numberSnapshot, () => "");
  const carried = useMemo(() => decodeCarriedNumber(key), [key]);
  return { carried, key };
}

function pastedSnapshot(): string {
  const n = carriedPasted().flatMap((r) => carriedReceipt(r.receipt, r.form) ?? [])[0];
  return n ? encodeCarriedNumber(n) : "";
}
/** DOL's record from "Add to my cases" that isn't saved or dropped yet (src/lib/carriedCase.ts), or null. */
export function useCarriedRecord(): DolCarried | null {
  const query = useSyncExternalStore(subscribeCarried, () => storedRecordQuery(), () => "");
  return useMemo(() => (query ? readDolCarry(new URLSearchParams(query)) : null), [query]);
}

const never = () => () => {};

/** The first receipt of a paste on its way to being saved (src/lib/uscis/pastedCarry.ts), so setup's box starts with it. */
export function usePastedNumber(): { carried: CarriedNumber | null; key: string } {
  const key = useSyncExternalStore(never, pastedSnapshot, () => "");
  const carried = useMemo(() => decodeCarriedNumber(key), [key]);
  return { carried, key };
}
