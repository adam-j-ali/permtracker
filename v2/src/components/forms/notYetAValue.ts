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

/** A day typed here outside its rule's first and last one. One the case already held stays, so the rest of the page can be saved. */
const outsideItsRule = ({ type, value, dataset, validity, willValidate }: HTMLInputElement): boolean =>
  type === "date" && willValidate && value !== dataset.drawnWith && (validity.rangeUnderflow || validity.rangeOverflow || validity.stepMismatch);

/**
 * Whether a box in the form holds something typed that no save would keep. The first one gets the cursor, out of the fold
 * it sits in, and an `invalid` event: the box says what's wrong itself, in the page's own words.
 */
export function askForAValue(form: HTMLFormElement): boolean {
  const box = Array.from(form.elements).find((el): el is HTMLInputElement => el instanceof HTMLInputElement && (unfinished(el) || outsideItsRule(el)));
  box?.closest("details")?.setAttribute("open", "");
  box?.focus();
  box?.dispatchEvent(new Event("invalid", { cancelable: true }));
  return !!box;
}
