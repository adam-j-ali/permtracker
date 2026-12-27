"use client";

import { useEffect, type RefObject } from "react";

import { isValidDateString } from "./DateInput";

/** Marks a box that holds something no save would keep, and says why: the browser's own validity carries it. */
export function useNotYetAValue(box: RefObject<HTMLInputElement | null>, why: string | null): void {
  useEffect(() => {
    box.current?.setCustomValidity(why ?? "");
  }, [box, why]);
}

/** Words where a code goes, letters where a number goes, half a date, or a year of two digits. */
const unfinished = (box: HTMLInputElement): boolean =>
  box.validity.customError || box.validity.badInput || (box.type === "date" && box.value !== "" && !isValidDateString(box.value));

/**
 * Whether a box in the form holds something typed that no save would keep. The first one gets the cursor, out of the fold
 * it sits in, and an `invalid` event: the box says what's wrong itself, in the page's own words.
 */
export function askForAValue(form: HTMLFormElement): boolean {
  const box = Array.from(form.elements).find((el): el is HTMLInputElement => el instanceof HTMLInputElement && unfinished(el));
  box?.closest("details")?.setAttribute("open", "");
  box?.focus();
  box?.dispatchEvent(new Event("invalid", { cancelable: true }));
  return !!box;
}
