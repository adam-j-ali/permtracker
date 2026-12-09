"use client";

import { useMemo, useSyncExternalStore } from "react";

import {
  decodeCarried,
  decodeCarriedNumber,
  encodeCarried,
  encodeCarriedNumber,
  readCarried,
  readCarriedNumber,
  subscribeCarried,
  type CarriedDates,
  type CarriedNumber,
} from "@/lib/carriedCase";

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
